export interface BrandLogoEntry {
  name: string;
  nameAr: string;
  logoUrl: string;
}

/**
 * Brand logos sourced from the repository's `Brand Logos/` folder and served
 * from `frontstore/public/assets/brands/`. Ordered with primary OEM brands
 * first to match ERPNEXT_BRANDS priority.
 */
export const BRAND_LOGO_DIRECTORY: BrandLogoEntry[] = [
  // Primary & Enterprise OEMs (matching ERPNEXT_BRANDS)
  { name: 'Dell', nameAr: 'ديل (Dell)', logoUrl: '/assets/brands/dell.png' },
  { name: 'Lenovo', nameAr: 'لينوفو (Lenovo)', logoUrl: '/assets/brands/lenovo.png' },
  { name: 'MSI', nameAr: 'إم إس آي (MSI)', logoUrl: '/assets/brands/msi.png' },
  { name: 'Konica Minolta', nameAr: 'كونيكا مينولتا (Konica Minolta)', logoUrl: '/assets/brands/konica-minolta.png' },
  { name: 'Canon', nameAr: 'كانون (Canon)', logoUrl: '/assets/brands/canon.png' },
  { name: 'Epson', nameAr: 'إبسون (Epson)', logoUrl: '/assets/brands/epson.png' },
  { name: 'Samsung', nameAr: 'سامسونج (Samsung)', logoUrl: '/assets/brands/samsung.png' },
  { name: 'LG', nameAr: 'إل جي (LG)', logoUrl: '/assets/brands/lg.png' },
  { name: 'Acer', nameAr: 'أيسر (Acer)', logoUrl: '/assets/brands/acer.png' },
  { name: 'Xerox', nameAr: 'زيروكس (Xerox)', logoUrl: '/assets/brands/xerox.png' },
  { name: 'Intel', nameAr: 'إنتل (Intel)', logoUrl: '/assets/brands/intel.png' },
  { name: 'AMD', nameAr: 'AMD', logoUrl: '/assets/brands/amd.png' },
  { name: 'ViewSonic', nameAr: 'فيو سونيك (ViewSonic)', logoUrl: '/assets/brands/viewsonic.png' },
  { name: 'Microsoft', nameAr: 'مايكروسوفت (Microsoft)', logoUrl: '/assets/brands/microsoft.png' },
  { name: 'TP-Link', nameAr: 'تي بي لينك (TP-Link)', logoUrl: '/assets/brands/tp-link.png' },
  { name: 'Cisco', nameAr: 'سيسكو (Cisco)', logoUrl: '/assets/brands/cisco.png' },
  { name: 'HyperX', nameAr: 'هايبر إكس (HyperX)', logoUrl: '/assets/brands/hyperx.png' },

  // Additional hardware, component & electronics brands from Brand Logos/
  { name: 'NVIDIA', nameAr: 'إنفيديا (NVIDIA)', logoUrl: '/assets/brands/nvidia.png' },
  { name: 'GeForce', nameAr: 'جي فورس (GeForce)', logoUrl: '/assets/brands/geforce.png' },
  { name: 'ASRock', nameAr: 'آزروك (ASRock)', logoUrl: '/assets/brands/asrock.png' },
  { name: 'Thermaltake', nameAr: 'ثيرمالتيك (Thermaltake)', logoUrl: '/assets/brands/thermaltake.png' },
  { name: 'HPE', nameAr: 'HPE', logoUrl: '/assets/brands/hpe.png' },
  { name: 'Huawei', nameAr: 'هواوي (Huawei)', logoUrl: '/assets/brands/huawei.png' },
  { name: 'IBM', nameAr: 'IBM', logoUrl: '/assets/brands/ibm.png' },
  { name: 'Sony', nameAr: 'سوني (Sony)', logoUrl: '/assets/brands/sony.png' },
  { name: 'Toshiba', nameAr: 'توشيبا (Toshiba)', logoUrl: '/assets/brands/toshiba.png' },
  { name: 'Sharp', nameAr: 'شارب (Sharp)', logoUrl: '/assets/brands/sharp.png' },
  { name: 'Philips', nameAr: 'فيليبس (Philips)', logoUrl: '/assets/brands/philips.png' },
  { name: 'JBL', nameAr: 'JBL', logoUrl: '/assets/brands/jbl.png' },
  { name: 'ZTE', nameAr: 'ZTE', logoUrl: '/assets/brands/zte.png' },
  { name: 'Hisense', nameAr: 'هايسنس (Hisense)', logoUrl: '/assets/brands/hisense.png' },
  { name: 'Honeywell', nameAr: 'هانيويل (Honeywell)', logoUrl: '/assets/brands/honeywell.png' },
  { name: 'Acer Predator', nameAr: 'بريداتور (Acer Predator)', logoUrl: '/assets/brands/acer-predator.png' },
  { name: 'PlayStation', nameAr: 'بلايستيشن (PlayStation)', logoUrl: '/assets/brands/playstation.png' },
  { name: 'Xbox', nameAr: 'إكس بوكس (Xbox)', logoUrl: '/assets/brands/xbox.png' },
  { name: 'Kenwood', nameAr: 'كينوود (Kenwood)', logoUrl: '/assets/brands/kenwood.png' },
];

const LOGO_LOOKUP = new Map<string, string>(
  BRAND_LOGO_DIRECTORY.map((b) => [b.name.toLowerCase(), b.logoUrl])
);
LOGO_LOOKUP.set('minolta', '/assets/brands/konica-minolta.png');
LOGO_LOOKUP.set('tplink', '/assets/brands/tp-link.png');
LOGO_LOOKUP.set('predator', '/assets/brands/acer-predator.png');

export function getBrandLogoUrl(brandName: string): string | null {
  return LOGO_LOOKUP.get(brandName.trim().toLowerCase()) ?? null;
}
