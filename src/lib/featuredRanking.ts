import { Product } from '../types/marketplace';
import { getProductTotalStock } from './variants';

/**
 * Menghitung skor performa produk berdasarkan penjualan (sold_count)
 * dan kualitas ulasan (avg_rating serta review_count).
 */
export function getProductPerformanceScore(product: Product): number {
  const sold = Math.max(0, product.sold_count || 0);
  const rating = Math.max(0, product.avg_rating || 0);
  const reviews = Math.max(0, product.review_count || 0);

  const reviewConfidence =
    reviews > 0
      ? Math.log10(reviews + 1) * 18 + Math.min(reviews, 20) * 1.2
      : 0;
  const reviewScore =
    reviews > 0 ? rating * (4 + reviewConfidence * 0.25) : 0;
  const salesScore = sold * 3;
  const stockPenalty = getProductTotalStock(product) > 0 ? 0 : -10000;

  return salesScore + reviewScore + stockPenalty;
}

/**
 * Membandingkan dua produk sehingga produk dengan penjualan & review terbaik
 * selalu tampil paling pertama.
 */
export function compareProductsByPerformance(a: Product, b: Product): number {
  const scoreDiff =
    getProductPerformanceScore(b) - getProductPerformanceScore(a);
  if (Math.abs(scoreDiff) > 0.001) return scoreDiff;

  const soldDiff = (b.sold_count || 0) - (a.sold_count || 0);
  if (soldDiff !== 0) return soldDiff;

  const ratingDiff = (b.avg_rating || 0) - (a.avg_rating || 0);
  if (Math.abs(ratingDiff) > 0.001) return ratingDiff;

  const reviewDiff = (b.review_count || 0) - (a.review_count || 0);
  if (reviewDiff !== 0) return reviewDiff;

  return Number(b.is_featured) - Number(a.is_featured);
}

/**
 * Menentukan 1 produk unggulan per category_id berdasarkan penjualan & review terbaik.
 * Hanya produk yang memiliki catatan penjualan atau ulasan (dan stok tersedia) yang dipilih.
 */
export function getCategoryTopProductMap(
  products: Product[]
): Record<string, string> {
  const grouped = new Map<string, Product[]>();
  products.forEach((p) => {
    if (!p.category_id) return;
    if ((p.sold_count || 0) <= 0 && (p.review_count || 0) <= 0) return;
    if (getProductTotalStock(p) <= 0) return;
    const list = grouped.get(p.category_id) || [];
    list.push(p);
    grouped.set(p.category_id, list);
  });

  const result: Record<string, string> = {};
  grouped.forEach((list, catId) => {
    const sorted = [...list].sort(compareProductsByPerformance);
    if (sorted[0]) {
      result[catId] = sorted[0].id;
    }
  });
  return result;
}
