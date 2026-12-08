const defaultSiteUrl = 'https://www.rccgdaystar.com.ng'

export function getParishBrand() {
  const siteUrl = (process.env.PUBLIC_APP_URL || defaultSiteUrl).replace(/\/+$/, '')

  return {
    name: 'RCCG Daystar Parish',
    tagline: 'FAITH · FAMILY · FELLOWSHIP',
    siteUrl,
    logoUrl: `${siteUrl}/logo/logo%201.png`,
    socialLinks: [
      { label: 'Facebook', mark: 'f', color: '#1877F2', url: '' },
      { label: 'Instagram', mark: 'IG', color: '#E4405F', url: '' },
      { label: 'YouTube', mark: 'YT', color: '#FF0000', url: '' },
      { label: 'WhatsApp', mark: 'WA', color: '#25D366', url: '' },
      { label: 'TikTok', mark: 'TT', color: '#000000', url: '' },
      { label: 'X', mark: 'X', color: '#000000', url: '' },
    ],
  }
}
