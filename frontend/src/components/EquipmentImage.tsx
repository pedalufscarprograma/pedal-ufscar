import { useEffect, useState } from 'react';
import { AlertTriangle, Bike, ImageIcon } from 'lucide-react';
import { getThumbnailUrl } from '../utils/cloudinaryImage';

interface EquipmentImageProps {
  photoUrl?: string | null;
  alt: string;
  equipmentType?: string;
  thumbnailWidth?: number;
  thumbnailHeight?: number;
  useOriginal?: boolean;
  className?: string;
  containerClassName?: string;
  compact?: boolean;
  showAdminRetryHint?: boolean;
}

/**
 * Exibe a imagem do equipamento com distinção explícita entre:
 * 1) Equipamento realmente sem foto cadastrada (placeholder neutro padrão).
 * 2) Falha de carregamento de uma URL existente (retenta uma vez com a URL original
 *    e, persistindo erro, exibe aviso visual explícito sem mascarar a falha).
 */
export function EquipmentImage({
  photoUrl,
  alt,
  equipmentType,
  thumbnailWidth = 160,
  thumbnailHeight,
  useOriginal = false,
  className = 'h-full w-full object-cover',
  containerClassName = 'h-14 w-20 rounded-xl',
  compact = false,
  showAdminRetryHint = false,
}: EquipmentImageProps) {
  const normalizedUrl = (photoUrl || '').trim();
  const initialSrc = normalizedUrl
    ? useOriginal
      ? normalizedUrl
      : getThumbnailUrl(normalizedUrl, thumbnailWidth, thumbnailHeight)
    : '';

  const [currentSrc, setCurrentSrc] = useState<string>(initialSrc);
  const [retriedOriginal, setRetriedOriginal] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    setCurrentSrc(initialSrc);
    setRetriedOriginal(false);
    setLoadFailed(false);
  }, [initialSrc]);

  if (!normalizedUrl) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-slate-100 text-slate-400 ${containerClassName}`}
        title="Equipamento sem imagem cadastrada"
      >
        {equipmentType === 'bike' ? (
          <Bike size={compact ? 20 : 30} />
        ) : (
          <ImageIcon size={compact ? 20 : 28} />
        )}
        {!compact && (
          <span className="mt-1.5 text-xs font-semibold text-slate-500">
            Sem imagem cadastrada
          </span>
        )}
      </div>
    );
  }

  if (loadFailed) {
    return (
      <div
        role="alert"
        className={`flex flex-col items-center justify-center border border-amber-300 bg-amber-50 px-2 text-center text-amber-800 ${containerClassName}`}
        title={
          showAdminRetryHint
            ? 'Falha ao carregar imagem no Cloudinary. Reenvie a foto na edição do equipamento.'
            : 'Não foi possível carregar a imagem deste equipamento.'
        }
      >
        <AlertTriangle size={compact ? 16 : 24} className="shrink-0 text-amber-600" />
        <span
          className={`mt-1 font-bold leading-tight ${
            compact ? 'text-[10px]' : 'text-xs'
          }`}
        >
          {compact ? 'Erro foto' : 'Falha ao carregar imagem'}
        </span>
        {!compact && showAdminRetryHint && (
          <span className="mt-0.5 text-[11px] font-medium text-amber-700">
            Reenvie a foto em Editar
          </span>
        )}
      </div>
    );
  }

  return (
    <div className={`overflow-hidden bg-slate-100 ${containerClassName}`}>
      <img
        src={currentSrc}
        alt={alt}
        loading="lazy"
        decoding="async"
        className={className}
        onError={() => {
          if (!retriedOriginal && currentSrc !== normalizedUrl) {
            setRetriedOriginal(true);
            setCurrentSrc(normalizedUrl);
            return;
          }
          setLoadFailed(true);
        }}
      />
    </div>
  );
}
