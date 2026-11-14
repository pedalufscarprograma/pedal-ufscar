/**
 * Gera uma URL otimizada de miniatura para imagens hospedadas no Cloudinary,
 * aplicando compressão automática (q_auto), formato moderno WebP/AVIF (f_auto)
 * e redimensionamento proporcional/recorte (c_fill) nas listagens.
 *
 * A URL original de alta resolução é preservada ao ampliar a imagem em modais.
 */
export function getThumbnailUrl(
  url?: string | null,
  width = 160,
  height?: number,
): string {
  if (!url) return '';

  if (
    !url.includes('res.cloudinary.com') ||
    !url.includes('/image/upload/')
  ) {
    return url;
  }

  // Evita duplicar transformações caso já existam na URL
  const afterUpload = url.split('/image/upload/')[1] || '';
  if (afterUpload.startsWith('f_auto') || afterUpload.startsWith('w_')) {
    return url;
  }

  const dimensions = height
    ? `c_fill,w_${width},h_${height}`
    : `c_limit,w_${width}`;

  return url.replace(
    '/image/upload/',
    `/image/upload/f_auto,q_auto,${dimensions}/`,
  );
}
