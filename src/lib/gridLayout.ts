export type MobileGridColumns = 1 | 2 | 3;
export type DesktopGridColumns = 2 | 3 | 4 | 5;

export const DEFAULT_MOBILE_GRID_COLUMNS: MobileGridColumns = 2;
export const DEFAULT_DESKTOP_GRID_COLUMNS: DesktopGridColumns = 4;

export function normalizeMobileGridColumns(raw: unknown): MobileGridColumns {
  const n = Number(raw);
  if (n === 1 || n === 2 || n === 3) return n;
  return DEFAULT_MOBILE_GRID_COLUMNS;
}

export function normalizeDesktopGridColumns(raw: unknown): DesktopGridColumns {
  const n = Number(raw);
  if (n === 2 || n === 3 || n === 4 || n === 5) return n;
  return DEFAULT_DESKTOP_GRID_COLUMNS;
}

const MOBILE_GRID_CLASSES: Record<MobileGridColumns, string> = {
  1: 'grid-cols-1 gap-3.5',
  2: 'grid-cols-2 gap-3',
  3: 'grid-cols-3 gap-2',
};

const DESKTOP_GRID_CLASSES: Record<DesktopGridColumns, string> = {
  2: 'md:grid-cols-2 lg:grid-cols-2 md:gap-4',
  3: 'md:grid-cols-3 lg:grid-cols-3 md:gap-4',
  4: 'md:grid-cols-3 lg:grid-cols-4 md:gap-4',
  5: 'md:grid-cols-4 lg:grid-cols-5 md:gap-3.5',
};

export function getProductGridContainerClass(
  mobileCols?: number,
  desktopCols?: number
): string {
  const m = normalizeMobileGridColumns(mobileCols);
  const d = normalizeDesktopGridColumns(desktopCols);
  return `grid ${MOBILE_GRID_CLASSES[m]} ${DESKTOP_GRID_CLASSES[d]}`;
}

export interface ProductCardScaleClasses {
  bodyPadding: string;
  titleText: string;
  metaText: string;
  startFromText: string;
  priceText: string;
  unitText: string;
  thumbBadge: string;
  thumbChipGap: string;
  featuredBadge: string;
  selectBtn: string;
  addBtn: string;
  addIcon: string;
  qtyBtn: string;
  qtyText: string;
  radius: string;
}

const MOBILE_SCALE_MAP: Record<MobileGridColumns, ProductCardScaleClasses> = {
  1: {
    bodyPadding: 'p-4 gap-3',
    titleText: 'text-[16px] leading-[1.35] min-h-[2.7rem]',
    metaText: 'mt-1 text-[12.5px]',
    startFromText: 'text-[12px]',
    priceText: 'text-[18px]',
    unitText: 'text-[12.5px]',
    thumbBadge: 'px-2 py-0.5 text-[11.5px]',
    thumbChipGap: 'left-2.5 top-2.5',
    featuredBadge: 'text-[11.5px] px-2 py-0.5',
    selectBtn: 'h-10 px-4 text-[13px]',
    addBtn: 'h-10 w-10',
    addIcon: 'h-4.5 w-4.5',
    qtyBtn: 'h-9 w-9',
    qtyText: 'min-w-[1.5rem] text-[14px]',
    radius: 'rounded-[16px]',
  },
  2: {
    bodyPadding: 'p-3 gap-2.5',
    titleText: 'text-[14px] leading-[1.35] min-h-[2.36rem]',
    metaText: 'mt-1 text-[11px]',
    startFromText: 'text-[11px]',
    priceText: 'text-[15px]',
    unitText: 'text-[11px]',
    thumbBadge: 'py-0.5 px-2 text-[11px]',
    thumbChipGap: 'left-2 top-2',
    featuredBadge: 'text-[11px] px-1.5 py-0.5',
    selectBtn: 'h-9 px-3.5 text-[12px]',
    addBtn: 'h-9 w-9',
    addIcon: 'h-4 w-4',
    qtyBtn: 'h-8 w-8',
    qtyText: 'min-w-[1.25rem] text-[13px]',
    radius: 'rounded-[15px]',
  },
  3: {
    bodyPadding: 'p-2 gap-1.5',
    titleText: 'text-[11.5px] leading-[1.3] min-h-[1.9rem]',
    metaText: 'mt-0.5 text-[10px]',
    startFromText: 'text-[9.5px]',
    priceText: 'text-[12.5px]',
    unitText: 'text-[10px]',
    thumbBadge: 'py-0.5 px-1.5 text-[9.5px]',
    thumbChipGap: 'left-1.5 top-1.5',
    featuredBadge: 'text-[9.5px] px-1 py-0.5',
    selectBtn: 'h-7 px-2 text-[10.5px]',
    addBtn: 'h-7 w-7',
    addIcon: 'h-3.5 w-3.5',
    qtyBtn: 'h-6 w-6',
    qtyText: 'min-w-[1rem] text-[11px]',
    radius: 'rounded-[12px]',
  },
};

const DESKTOP_SCALE_MAP: Record<DesktopGridColumns, ProductCardScaleClasses> = {
  2: {
    bodyPadding: 'md:p-4 md:gap-3',
    titleText: 'md:text-[17px] md:leading-[1.35] md:min-h-[2.87rem]',
    metaText: 'md:mt-1 md:text-[13px]',
    startFromText: 'md:text-[12px]',
    priceText: 'md:text-[19px]',
    unitText: 'md:text-[13px]',
    thumbBadge: 'md:px-2.5 md:py-1 md:text-[12px]',
    thumbChipGap: 'md:left-3 md:top-3',
    featuredBadge: 'md:text-[12px] md:px-2 md:py-0.5',
    selectBtn: 'md:h-10 md:px-4 md:text-[13px]',
    addBtn: 'md:h-10 md:w-10',
    addIcon: 'md:h-4.5 md:w-4.5',
    qtyBtn: 'md:h-9 md:w-9',
    qtyText: 'md:min-w-[1.5rem] md:text-[14px]',
    radius: 'md:rounded-[16px]',
  },
  3: {
    bodyPadding: 'md:p-3.5 md:gap-2.5',
    titleText: 'md:text-[15.5px] md:leading-[1.35] md:min-h-[2.6rem]',
    metaText: 'md:mt-1 md:text-[12px]',
    startFromText: 'md:text-[11.5px]',
    priceText: 'md:text-[17px]',
    unitText: 'md:text-[12px]',
    thumbBadge: 'md:px-2 md:py-0.5 md:text-[11.5px]',
    thumbChipGap: 'md:left-2.5 md:top-2.5',
    featuredBadge: 'md:text-[11.5px] md:px-1.5 md:py-0.5',
    selectBtn: 'md:h-9 md:px-3.5 md:text-[12.5px]',
    addBtn: 'md:h-9 md:w-9',
    addIcon: 'md:h-4 md:w-4',
    qtyBtn: 'md:h-8 md:w-8',
    qtyText: 'md:min-w-[1.35rem] md:text-[13px]',
    radius: 'md:rounded-[15px]',
  },
  4: {
    bodyPadding: 'md:p-3.5 md:gap-2.5',
    titleText: 'md:text-[15px] md:leading-[1.35] md:min-h-[2.5rem]',
    metaText: 'md:mt-1 md:text-[11.5px]',
    startFromText: 'md:text-[11px]',
    priceText: 'md:text-[16px]',
    unitText: 'md:text-[12px]',
    thumbBadge: 'md:px-2 md:py-0.5 md:text-[11px]',
    thumbChipGap: 'md:left-2 md:top-2',
    featuredBadge: 'md:text-[11px] md:px-1.5 md:py-0.5',
    selectBtn: 'md:h-9 md:px-3.5 md:text-[12px]',
    addBtn: 'md:h-9 md:w-9',
    addIcon: 'md:h-4 md:w-4',
    qtyBtn: 'md:h-8 md:w-8',
    qtyText: 'md:min-w-[1.25rem] md:text-[13px]',
    radius: 'md:rounded-[15px]',
  },
  5: {
    bodyPadding: 'md:p-2.5 md:gap-2',
    titleText: 'md:text-[13px] md:leading-[1.3] md:min-h-[2.1rem]',
    metaText: 'md:mt-0.5 md:text-[10.5px]',
    startFromText: 'md:text-[10px]',
    priceText: 'md:text-[14px]',
    unitText: 'md:text-[11px]',
    thumbBadge: 'md:px-1.5 md:py-0.5 md:text-[10px]',
    thumbChipGap: 'md:left-1.5 md:top-1.5',
    featuredBadge: 'md:text-[10px] md:px-1.5 md:py-0.5',
    selectBtn: 'md:h-8 md:px-2.5 md:text-[11.5px]',
    addBtn: 'md:h-8 md:w-8',
    addIcon: 'md:h-3.5 md:w-3.5',
    qtyBtn: 'md:h-7 md:w-7',
    qtyText: 'md:min-w-[1.1rem] md:text-[12px]',
    radius: 'md:rounded-[13px]',
  },
};

export function getProductCardScaleClasses(
  mobileCols?: number,
  desktopCols?: number,
  forceViewport?: 'mobile' | 'desktop'
): ProductCardScaleClasses {
  const m = normalizeMobileGridColumns(mobileCols);
  const d = normalizeDesktopGridColumns(desktopCols);
  const baseMobile = MOBILE_SCALE_MAP[m];

  if (forceViewport === 'mobile') {
    return baseMobile;
  }

  if (forceViewport === 'desktop') {
    // Strip md: prefixes when rendering desktop-forced preview inside a constrained box
    const dRaw = DESKTOP_SCALE_MAP[d];
    return {
      bodyPadding: dRaw.bodyPadding.replaceAll('md:', ''),
      titleText: dRaw.titleText.replaceAll('md:', ''),
      metaText: dRaw.metaText.replaceAll('md:', ''),
      startFromText: dRaw.startFromText.replaceAll('md:', ''),
      priceText: dRaw.priceText.replaceAll('md:', ''),
      unitText: dRaw.unitText.replaceAll('md:', ''),
      thumbBadge: dRaw.thumbBadge.replaceAll('md:', ''),
      thumbChipGap: dRaw.thumbChipGap.replaceAll('md:', ''),
      featuredBadge: dRaw.featuredBadge.replaceAll('md:', ''),
      selectBtn: dRaw.selectBtn.replaceAll('md:', ''),
      addBtn: dRaw.addBtn.replaceAll('md:', ''),
      addIcon: dRaw.addIcon.replaceAll('md:', ''),
      qtyBtn: dRaw.qtyBtn.replaceAll('md:', ''),
      qtyText: dRaw.qtyText.replaceAll('md:', ''),
      radius: dRaw.radius.replaceAll('md:', ''),
    };
  }

  const dScale = DESKTOP_SCALE_MAP[d];
  return {
    bodyPadding: `${baseMobile.bodyPadding} ${dScale.bodyPadding}`,
    titleText: `${baseMobile.titleText} ${dScale.titleText}`,
    metaText: `${baseMobile.metaText} ${dScale.metaText}`,
    startFromText: `${baseMobile.startFromText} ${dScale.startFromText}`,
    priceText: `${baseMobile.priceText} ${dScale.priceText}`,
    unitText: `${baseMobile.unitText} ${dScale.unitText}`,
    thumbBadge: `${baseMobile.thumbBadge} ${dScale.thumbBadge}`,
    thumbChipGap: `${baseMobile.thumbChipGap} ${dScale.thumbChipGap}`,
    featuredBadge: `${baseMobile.featuredBadge} ${dScale.featuredBadge}`,
    selectBtn: `${baseMobile.selectBtn} ${dScale.selectBtn}`,
    addBtn: `${baseMobile.addBtn} ${dScale.addBtn}`,
    addIcon: `${baseMobile.addIcon} ${dScale.addIcon}`,
    qtyBtn: `${baseMobile.qtyBtn} ${dScale.qtyBtn}`,
    qtyText: `${baseMobile.qtyText} ${dScale.qtyText}`,
    radius: `${baseMobile.radius} ${dScale.radius}`,
  };
}

export const MOBILE_GRID_PRESETS: {
  cols: MobileGridColumns;
  label: string;
  fontLabel: string;
  desc: string;
}[] = [
  {
    cols: 1,
    label: '1 Kolom (Besar)',
    fontLabel: 'Judul 16px · Harga 18px',
    desc: 'Huruf paling besar & foto lega untuk kenyamanan maksimal di HP.',
  },
  {
    cols: 2,
    label: '2 Kolom (Standar)',
    fontLabel: 'Judul 14px · Harga 15px',
    desc: 'Seimbang, cepat memindai produk tanpa terasa sempit.',
  },
  {
    cols: 3,
    label: '3 Kolom (Padat)',
    fontLabel: 'Judul 11.5px · Harga 12.5px',
    desc: 'Lebih banyak produk terlihat sekaligus dalam satu layar.',
  },
];

export const DESKTOP_GRID_PRESETS: {
  cols: DesktopGridColumns;
  label: string;
  fontLabel: string;
  desc: string;
}[] = [
  {
    cols: 2,
    label: '2 Kolom',
    fontLabel: 'Judul 17px · Harga 19px',
    desc: 'Kartu ekstra lebar & huruf besar.',
  },
  {
    cols: 3,
    label: '3 Kolom',
    fontLabel: 'Judul 15.5px · Harga 17px',
    desc: 'Proporsional untuk layar sedang.',
  },
  {
    cols: 4,
    label: '4 Kolom (Standar)',
    fontLabel: 'Judul 15px · Harga 16px',
    desc: 'Tata letak katalog standar desktop.',
  },
  {
    cols: 5,
    label: '5 Kolom (Padat)',
    fontLabel: 'Judul 13px · Harga 14px',
    desc: 'Etalase padat dengan huruf ringkas.',
  },
];
