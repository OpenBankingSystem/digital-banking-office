import { useEffect, useState } from 'react';
import { Building2 } from 'lucide-react';
import { currentProfile } from '../api/auth';
import { getCurrentLogo, type CorporateLogoResponse } from '../api/corpClients';

interface CompanyAvatarProps {
  name: string;
  profileReference: string;
  logo?: CorporateLogoResponse | null;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const sizes = { sm: 'h-9 w-9', md: 'h-10 w-10', lg: 'h-14 w-14' };

/** A company's own mark stays beside its name, separate from the banking system brand. */
export function CompanyAvatar({ name, profileReference, logo, size = 'md', className = '' }: CompanyAvatarProps) {
  const digest = logo?.digest;
  const contextKey = `${profileReference}:${digest ?? ''}`;
  const [image, setImage] = useState<{ key: string; url: string } | null>(null);
  const initials = name.replace(/["«»„“”]/g, '').trim().split(/\s+/).filter(Boolean)
    .slice(0, 2).map(part => Array.from(part)[0]).join('').toLocaleUpperCase();

  useEffect(() => {
    setImage(null);
    if (!digest || !profileReference || currentProfile() !== profileReference) return;
    const controller = new AbortController();
    let cancelled = false;
    let objectUrl: string | undefined;
    void getCurrentLogo(controller.signal).then(blob => {
      if (cancelled || currentProfile() !== profileReference) return;
      objectUrl = URL.createObjectURL(blob);
      setImage({ key: contextKey, url: objectUrl });
    }).catch(() => {
      // A missing, inaccessible, or unavailable logo keeps the company's initials visible.
    });
    return () => {
      cancelled = true;
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [profileReference, digest, contextKey]);

  const imageUrl = image?.key === contextKey ? image.url : null;
  return <span role="img" aria-label={name || undefined} title={name || undefined}
    className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-xl border border-blue-100 bg-blue-50 text-xs font-bold text-blue-700 ${sizes[size]} ${className}`}>
    {imageUrl
      ? <img src={imageUrl} alt="" className="h-full w-full bg-white object-contain p-1" onError={() => setImage(null)} />
      : initials || <Building2 aria-hidden="true" className="h-5 w-5" />}
  </span>;
}
