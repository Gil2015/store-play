#!/usr/bin/env python3
import argparse
import io
import json
import os
import re
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

try:
    from PIL import Image, ImageOps, features
except ImportError:
    Image = ImageOps = features = None


ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / 'src/data/37.2.json'
DESTINATION = ROOT / 'src/assets/cards'
ART_BASE = 'https://art.hearthstonejson.com/v1/256x/'
CARD_ID = re.compile(r'[A-Za-z0-9][A-Za-z0-9_-]*')
MAX_EDGE = 192
QUALITY = 76


def card_id(value):
    if not isinstance(value, str) or not CARD_ID.fullmatch(value):
        raise ValueError(f'无效的卡牌 ID：{value!r}')
    return value


def catalog_ids(path):
    data = json.loads(path.read_text(encoding='utf-8'))
    if not isinstance(data, dict) or not isinstance(data.get('cards'), list):
        raise ValueError('资料文件需要提供 cards 列表。')

    ids = []
    seen = set()
    for entry in data['cards']:
        identifier = card_id(entry.get('id') if isinstance(entry, dict) else None)
        if identifier.casefold() in seen:
            raise ValueError(f'卡牌 ID 对应的文件名重复：{identifier}')
        seen.add(identifier.casefold())
        ids.append(identifier)
    return ids


def valid_thumbnail(path):
    try:
        with Image.open(path) as image:
            if image.format != 'WEBP' or max(image.size) > MAX_EDGE or image.is_animated:
                return False
            image.load()
            return True
    except (OSError, Image.DecompressionBombError):
        return False


def write_thumbnail(source, destination):
    with Image.open(source) as image:
        thumbnail = ImageOps.exif_transpose(image)
        has_alpha = 'A' in thumbnail.getbands() or 'transparency' in thumbnail.info
        thumbnail = thumbnail.convert('RGBA' if has_alpha else 'RGB')
        thumbnail.thumbnail((MAX_EDGE, MAX_EDGE), Image.Resampling.LANCZOS)

    destination.parent.mkdir(parents=True, exist_ok=True)
    temporary_path = None
    try:
        with tempfile.NamedTemporaryFile(dir=destination.parent, suffix='.webp', delete=False) as temporary:
            temporary_path = Path(temporary.name)
            thumbnail.save(temporary, format='WEBP', quality=QUALITY, method=6)
        os.chmod(temporary_path, 0o644)
        temporary_path.replace(destination)
    finally:
        if temporary_path is not None:
            temporary_path.unlink(missing_ok=True)


def download(identifier):
    url = f'{ART_BASE}{identifier}.webp'
    result = subprocess.run(
        ['curl', '-sLf', '--show-error', '--proto', '=https', '--proto-redir', '=https',
         '--retry', '2', '--retry-max-time', '30', '--max-time', '15',
         '--max-filesize', '2097152', url],
        capture_output=True,
    )
    if result.returncode != 0:
        message = result.stderr.decode('utf-8', errors='replace').strip()
        raise OSError(message or f'下载失败（curl {result.returncode}）')
    return io.BytesIO(result.stdout)


def sync_assets(catalog, from_dir):
    identifiers = catalog_ids(catalog)

    def sync_card(identifier):
        destination = DESTINATION / f'{identifier}.webp'
        if valid_thumbnail(destination):
            return False, None
        try:
            source = from_dir / destination.name if from_dir else download(identifier)
            write_thumbnail(source, destination)
            return True, None
        except (OSError, ValueError, Image.DecompressionBombError) as error:
            return False, f'{identifier}  {error}'

    with ThreadPoolExecutor(max_workers=6) as workers:
        results = list(workers.map(sync_card, identifiers))

    written = sum(wrote for wrote, _ in results)
    errors = [error for _, error in results if error]
    for error in errors:
        print(error, file=sys.stderr)
    kept = len(identifiers) - written - len(errors)
    print(f'卡图同步完成。写入 {written} 张，保留 {kept} 张，失败 {len(errors)} 张。')
    return 1 if errors else 0


def main():
    parser = argparse.ArgumentParser(description='将卡图压缩成最长边 192 px 的 WebP。')
    commands = parser.add_subparsers(dest='command')
    sync = commands.add_parser('sync', help='按资料中的卡牌 ID 补齐卡图（默认）')
    sync.add_argument('--catalog', type=Path, default=CATALOG, help='指定资料 JSON 文件')
    sync.add_argument('--from-dir', type=Path, help='从目录读取 <卡牌 ID>.webp')
    local = commands.add_parser('set', help='用本地文件生成或替换一张卡图')
    local.add_argument('card_id', help='卡牌 ID，区分大小写')
    local.add_argument('image', type=Path, help='图片文件，比如 PNG、JPG 或 WebP')
    args = parser.parse_args()

    if features is None:
        parser.exit(1, '请先安装 Pillow：python3 -m pip install Pillow\n')
    if not features.check('webp'):
        parser.exit(1, '当前 Pillow 不支持 WebP 编码。\n')

    try:
        if args.command == 'set':
            destination = DESTINATION / f'{card_id(args.card_id)}.webp'
            write_thumbnail(args.image, destination)
            print(f'{destination.relative_to(ROOT)} · {destination.stat().st_size:,} 字节')
            return 0
        return sync_assets(getattr(args, 'catalog', CATALOG), getattr(args, 'from_dir', None))
    except (OSError, ValueError, Image.DecompressionBombError) as error:
        parser.exit(1, f'{error}\n')


if __name__ == '__main__':
    sys.exit(main())
