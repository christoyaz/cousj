// Gives every avatar under it the link of a photo the server lets this member see (05 M45, review-log X1-11).
import type { ReactNode } from 'react';
import { AvatarPhotoContext } from '../../ui/Avatar';
import { usePhotoLink } from './queries';

export function PhotoProvider({ children }: { children: ReactNode }) {
  return <AvatarPhotoContext.Provider value={usePhotoLink}>{children}</AvatarPhotoContext.Provider>;
}
