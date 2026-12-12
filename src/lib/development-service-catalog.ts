export interface DevelopmentServiceOption {
  id: string;
  name: string;
  pricePerThousand: number;
}

export interface DevelopmentPlatform {
  id: string;
  name: string;
  domains: string[];
  options: DevelopmentServiceOption[];
}

/** Illustrative catalog only. Replace with server-provided services before production. */
export const DEVELOPMENT_ORDER_LIMITS = { min: 100, max: 50_000, minPerProviderRun: 25 } as const;

export const developmentServiceCatalog: DevelopmentPlatform[] = [
  { id: 'instagram', name: 'Instagram', domains: ['instagram.com'], options: [{ id: 'views', name: 'Views', pricePerThousand: 0.24 }, { id: 'likes', name: 'Likes', pricePerThousand: 1.85 }, { id: 'comments', name: 'Comments', pricePerThousand: 8.4 }, { id: 'shares', name: 'Shares', pricePerThousand: 2.1 }, { id: 'reposts', name: 'Reposts', pricePerThousand: 4.8 }, { id: 'saves', name: 'Saves', pricePerThousand: 2.75 }, { id: 'followers', name: 'Followers', pricePerThousand: 2.4 }] },
  { id: 'tiktok', name: 'TikTok', domains: ['tiktok.com'], options: [{ id: 'views', name: 'Views', pricePerThousand: 0.18 }, { id: 'likes', name: 'Likes', pricePerThousand: 1.25 }, { id: 'comments', name: 'Comments', pricePerThousand: 5.6 }, { id: 'shares', name: 'Shares', pricePerThousand: 1.7 }, { id: 'reposts', name: 'Reposts', pricePerThousand: 3.25 }, { id: 'saves', name: 'Saves', pricePerThousand: 2.3 }] },
  { id: 'youtube', name: 'YouTube', domains: ['youtube.com', 'youtu.be'], options: [{ id: 'views', name: 'Views', pricePerThousand: 0.72 }, { id: 'likes', name: 'Likes', pricePerThousand: 2.4 }, { id: 'comments', name: 'Comments', pricePerThousand: 12.5 }, { id: 'shares', name: 'Shares', pricePerThousand: 3.6 }, { id: 'reposts', name: 'Reposts', pricePerThousand: 4.5 }, { id: 'saves', name: 'Saves', pricePerThousand: 2.1 }] },
  { id: 'facebook', name: 'Facebook', domains: ['facebook.com', 'fb.watch'], options: [{ id: 'views', name: 'Views', pricePerThousand: 0.3 }, { id: 'likes', name: 'Likes', pricePerThousand: 1.5 }, { id: 'comments', name: 'Comments', pricePerThousand: 7.5 }, { id: 'shares', name: 'Shares', pricePerThousand: 2.8 }, { id: 'reposts', name: 'Reposts', pricePerThousand: 3.2 }, { id: 'saves', name: 'Saves', pricePerThousand: 2.0 }] },
  { id: 'x', name: 'X', domains: ['x.com', 'twitter.com'], options: [{ id: 'views', name: 'Views', pricePerThousand: 0.4 }, { id: 'likes', name: 'Likes', pricePerThousand: 1.7 }, { id: 'comments', name: 'Comments', pricePerThousand: 9.0 }, { id: 'shares', name: 'Shares', pricePerThousand: 2.5 }, { id: 'reposts', name: 'Reposts', pricePerThousand: 2.9 }, { id: 'saves', name: 'Saves', pricePerThousand: 1.9 }] },
];

export function getDevelopmentPlatform(platformId: string): DevelopmentPlatform | undefined {
  return developmentServiceCatalog.find(platform => platform.id === platformId);
}

export function getDevelopmentService(platformId: string, serviceId: string): DevelopmentServiceOption | undefined {
  return getDevelopmentPlatform(platformId)?.options.find(service => service.id === serviceId);
}
