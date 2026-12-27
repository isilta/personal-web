export type ArtMediaKind = 'image' | 'audio' | 'video';

export function artMediaKind(file: string): ArtMediaKind {
  if (/\.(?:mp3|ogg)$/i.test(file)) return 'audio';
  if (/\.(?:mp4|webm)$/i.test(file)) return 'video';
  return 'image';
}
