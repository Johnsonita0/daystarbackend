const defaultSiteUrl = 'https://www.rccgdaystar.com.ng'

export function getParishBrand() {
  const siteUrl = (process.env.PUBLIC_APP_URL || defaultSiteUrl).replace(/\/+$/, '')

  return {
    name: 'RCCG Daystar Parish',
    tagline: 'FAITH · FAMILY · FELLOWSHIP',
    siteUrl,
    logoUrl: `${siteUrl}/logo/logo%201.png`,
    socialLinks: [
      { platform: 'facebook', label: 'Facebook', color: '#1877F2', url: '' },
      { platform: 'instagram', label: 'Instagram', color: '#E4405F', url: '' },
      { platform: 'youtube', label: 'YouTube', color: '#FF0000', url: '' },
      { platform: 'whatsapp', label: 'WhatsApp', color: '#25D366', url: '' },
      { platform: 'tiktok', label: 'TikTok', color: '#000000', url: '' },
      { platform: 'x', label: 'X', color: '#000000', url: '' },
    ],
  }
}
