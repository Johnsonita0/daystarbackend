const defaultSiteUrl = 'https://www.rccgdaystar.com.ng'

export function getParishBrand() {
  const siteUrl = (process.env.PUBLIC_APP_URL || defaultSiteUrl).replace(/\/+$/, '')

  return {
    name: 'RCCG Daystar Parish',
    tagline: 'FAITH · FAMILY · FELLOWSHIP',
    siteUrl,
    logoUrl: `${siteUrl}/logo/logo%201.png`,
    socialLinks: [],
  }
}
