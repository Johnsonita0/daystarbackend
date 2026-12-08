const defaultSiteUrl = 'https://www.rccgdaystar.com.ng'

export function getParishBrand() {
  const siteUrl = (process.env.PUBLIC_APP_URL || defaultSiteUrl).replace(/\/+$/, '')

  return {
    name: 'RCCG Daystar Parish',
    tagline: 'FAITH · FAMILY · FELLOWSHIP',
    siteUrl,
    logoUrl: `${siteUrl}/logo/logo%201.png`,
    socialLinks: [
      { platform: 'facebook', label: 'Facebook', color: '#1877F2', url: 'https://www.facebook.com/share/19zXXsWF9R/?mibextid=wwXIfr' },
      { platform: 'instagram', label: 'Instagram', color: '#E4405F', url: 'https://www.instagram.com/rccg_daystar?gwpx=MXRhaGVwYWs3YzY2dg%3D%3D&utm_source=qr' },
      { platform: 'youtube', label: 'YouTube', color: '#FF0000', url: 'https://youtube.com/@rccgdaystarzone-h2j?si=AppqtzYkAW8TT6J3' },
      { platform: 'whatsapp', label: 'WhatsApp', color: '#25D366', url: '' },
      { platform: 'tiktok', label: 'TikTok', color: '#000000', url: '' },
      { platform: 'x', label: 'X', color: '#000000', url: '' },
    ],
  }
}
