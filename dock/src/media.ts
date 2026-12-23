// Which files each show tool takes, and reading a PNG's size for pins.

import { openSync, readSync, closeSync } from 'node:fs'
import { extname } from 'node:path'
import type { ShowTool } from './types.ts'

const EXT: Record<ShowTool, RegExp> = {
  image: /^\.(png|jpe?g|webp|gif|tiff?|heic|heif|bmp|avif|svg)$/,
  video: /^\.(mp4|mov|m4v|webm|gif)$/,
  audio: /^\.(mp3|wav|m4a|aac|ogg|oga|flac)$/,
  document: /^\.(pdf|md|markdown|mmd|mermaid)$/,
  html: /^\.html?$/,
}

export const ACCEPTS: Record<ShowTool, string> = {
  image: 'PNG, JPEG, WebP, GIF, TIFF, HEIC, AVIF or SVG',
  video: 'MP4, MOV, M4V, WebM or GIF',
  audio: 'MP3, WAV, M4A, AAC, OGG or FLAC',
  document: 'PDF, Markdown (.md, .markdown) or Mermaid (.mmd, .mermaid)',
  html: '.html or .htm',
}

export function accepts(tool: ShowTool, path: string): boolean {
  return EXT[tool].test(extname(path).toLowerCase())
}

export function documentFormat(path: string): 'pdf' | 'markdown' | 'mermaid' {
  const ext = extname(path).toLowerCase()
  if (ext === '.pdf') return 'pdf'
  if (ext === '.mmd' || ext === '.mermaid') return 'mermaid'
  return 'markdown'
}

/** A PNG's pixel size from its IHDR chunk; null for anything else. */
export function pngSize(path: string): { width: number; height: number } | null {
  let fd: number | null = null
  try {
    fd = openSync(path, 'r')
    const b = Buffer.alloc(24)
    if (readSync(fd, b, 0, 24, 0) !== 24) return null
    if (b[0] !== 0x89 || b[1] !== 0x50 || b[2] !== 0x4e || b[3] !== 0x47) return null
    return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) }
  } catch {
    return null
  } finally {
    if (fd !== null) closeSync(fd)
  }
}

const TYPES: Record<string, string> = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.tif': 'image/tiff', '.tiff': 'image/tiff', '.heic': 'image/heic', '.heif': 'image/heif', '.bmp': 'image/bmp',
  '.avif': 'image/avif', '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.oga': 'audio/ogg', '.flac': 'audio/flac',
  '.pdf': 'application/pdf', '.md': 'text/markdown; charset=utf-8', '.markdown': 'text/markdown; charset=utf-8',
  '.mmd': 'text/plain; charset=utf-8', '.mermaid': 'text/plain; charset=utf-8',
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf',
}

export function contentType(path: string): string {
  return TYPES[extname(path).toLowerCase()] ?? 'application/octet-stream'
}
