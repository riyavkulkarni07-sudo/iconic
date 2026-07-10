// constants/options.ts — quiz options shared by onboarding and profile editing.

export type Dept = 'womens' | 'mens' | 'all' | 'unspecified';

export const DEPTS: { key: Dept; title: string; sub: string }[] = [
  { key: 'womens', title: 'Womenswear', sub: 'fits, cuts & vibes from the women\u2019s side' },
  { key: 'mens', title: 'Menswear', sub: 'fits, cuts & vibes from the men\u2019s side' },
  { key: 'all', title: 'All of it', sub: 'judge the fit, not the section' },
];

export const VIBES: Record<Dept, string[]> = {
  womens: ['Streetwear', 'K-fashion', 'Soft girl', 'Coquette', 'Y2K', 'Old money', 'Minimal', 'Athleisure'],
  mens: ['Streetwear', 'K-fashion', 'Techwear', 'Smart casual', 'Old money', 'Minimal', 'Grunge', 'Athleisure'],
  all: ['Streetwear', 'K-fashion', 'Minimal', 'Y2K', 'Techwear', 'Old money', 'Soft girl', 'Athleisure'],
  unspecified: ['Streetwear', 'K-fashion', 'Minimal', 'Y2K', 'Techwear', 'Old money', 'Soft girl', 'Athleisure'],
};

export const OCCASIONS = ['College', 'Work', 'Dates', 'Parties', 'Everyday', 'Gym', 'Festive', 'Travel'];

export const BUDGETS: { label: string; min: number | null; max: number | null }[] = [
  { label: 'Under \u20B9500', min: 0, max: 500 },
  { label: '\u20B9500 \u2013 \u20B91,500', min: 500, max: 1500 },
  { label: '\u20B91,500 \u2013 \u20B93,000', min: 1500, max: 3000 },
  { label: '\u20B93,000+', min: 3000, max: null },
  { label: 'Prefer not to say', min: null, max: null },
];