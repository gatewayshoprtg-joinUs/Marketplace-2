import {
  Address,
  AdminDashboardSummary,
  Category,
  Order,
  OrderItem,
  OrderStatus,
  Product,
  ProductReview,
  ProductReviewListResponse,
  Profile,
  ReviewEligibilityResponse,
} from '../types/marketplace';
import { emitTransactionSyncEvent } from './externalNotifications';
import { resolveImageUrl, toRelativeImagePath } from '../config/storeConfig';

export const MOCK_AUTH_CHANGE_EVENT = 'pasar-lokal-mock-auth-change';
const STORAGE_KEY = 'pasar_lokal_mock_store_v1';
const DEMO_SELLER_ID = 'seller-pasar-lokal-1';

const NOW_ISO = new Date().toISOString();

const SEED_CATEGORIES: Category[] = [
  {
    id: 'cat-beras-pokok',
    name: 'Bahan Pokok',
    slug: 'bahan-pokok',
    icon_name: 'wheat',
    venue_slug: 'pasar-inpres',
    sort_order: 1,
    is_active: true,
  },
  {
    id: 'cat-sayur-bumbu',
    name: 'Sayur & Bumbu',
    slug: 'sayur-bumbu',
    icon_name: 'leaf',
    venue_slug: 'pasar-inpres',
    sort_order: 2,
    is_active: true,
  },
  {
    id: 'cat-daging-ikan',
    name: 'Daging, Ikan & Telur',
    slug: 'daging-ikan-telur',
    icon_name: 'drumstick',
    venue_slug: 'pasar-inpres',
    sort_order: 3,
    is_active: true,
  },
  {
    id: 'cat-fashion-mall',
    name: 'Fashion & Sepatu',
    slug: 'fashion-sepatu',
    icon_name: 'shirt',
    venue_slug: 'mall',
    sort_order: 4,
    is_active: true,
  },
  {
    id: 'cat-elektronik-mall',
    name: 'Gadget & Audio',
    slug: 'gadget-audio',
    icon_name: 'smartphone',
    venue_slug: 'mall',
    sort_order: 5,
    is_active: true,
  },
  {
    id: 'cat-skincare-mall',
    name: 'Skincare & Kecantikan',
    slug: 'skincare-kecantikan',
    icon_name: 'sparkles',
    venue_slug: 'mall',
    sort_order: 6,
    is_active: true,
  },
  {
    id: 'cat-thrift-pakaian',
    name: 'Thrift Pakaian',
    slug: 'thrift-pakaian',
    icon_name: 'tag',
    venue_slug: 'rombengan',
    sort_order: 7,
    is_active: true,
  },
  {
    id: 'cat-preloved-tas',
    name: 'Tas & Sepatu Preloved',
    slug: 'tas-sepatu-preloved',
    icon_name: 'shopping-bag',
    venue_slug: 'rombengan',
    sort_order: 8,
    is_active: true,
  },
  {
    id: 'cat-minuman-snack',
    name: 'Minuman & Camilan',
    slug: 'minuman-camilan',
    icon_name: 'cup-soda',
    venue_slug: 'mini-market',
    sort_order: 9,
    is_active: true,
  },
  {
    id: 'cat-kebersihan',
    name: 'Kebersihan Rumah',
    slug: 'kebersihan-rumah',
    icon_name: 'shopping-basket',
    venue_slug: 'mini-market',
    sort_order: 10,
    is_active: true,
  },
  {
    id: 'cat-kios-sembako',
    name: 'Sembako Eceran',
    slug: 'sembako-eceran',
    icon_name: 'coffee',
    venue_slug: 'kios',
    sort_order: 11,
    is_active: true,
  },
  {
    id: 'cat-kuliner-lauk',
    name: 'Lauk & Jajanan',
    slug: 'lauk-jajanan',
    icon_name: 'utensils',
    venue_slug: 'kuliner',
    sort_order: 12,
    is_active: true,
  },
];

const SEED_PRODUCTS: Product[] = [
  {
    id: 'prod-beras-pandan',
    seller_id: DEMO_SELLER_ID,
    category_id: 'cat-beras-pokok',
    category_name: 'Bahan Pokok',
    venue_slug: 'pasar-inpres',
    name: 'Beras Pandan Wangi Pulen',
    slug: 'beras-pandan-wangi-pulen',
    description:
      'Beras putih lokal pilihan dengan aroma pandan alami, tekstur pulen, bersih tanpa pemutih dan cocok untuk masakan keluarga sehari-hari.',
    price_idr: 74000,
    cost_price_idr: 66000,
    stock: 42,
    weight_gram: 5000,
    unit: 'karung 5 kg',
    image_paths: ['/src/assets/images/product_beras_pandan_wangi_1795863245736.jpg'],
    image_url: '/src/assets/images/product_beras_pandan_wangi_1795863245736.jpg',
    estimated_delivery_text: 'Tiba 1–2 jam',
    variant_group_name: 'Kemasan',
    variants: [
      {
        id: 'var-beras-2kg',
        name: 'Eceran 2 kg',
        price_idr: 31000,
        cost_price_idr: 27000,
        stock: 20,
        is_active: true,
      },
      {
        id: 'var-beras-5kg',
        name: 'Karung 5 kg',
        price_idr: 74000,
        cost_price_idr: 66000,
        stock: 22,
        is_active: true,
      },
    ],
    is_featured: true,
    is_active: true,
    avg_rating: 4.9,
    review_count: 34,
    sold_count: 148,
    created_at: NOW_ISO,
    updated_at: NOW_ISO,
  },
  {
    id: 'prod-sayur-hidroponik',
    seller_id: DEMO_SELLER_ID,
    category_id: 'cat-sayur-bumbu',
    category_name: 'Sayur & Bumbu',
    venue_slug: 'pasar-inpres',
    name: 'Paket Sayur Hidroponik Segar',
    slug: 'paket-sayur-hidroponik-segar',
    description:
      'Dipetik pagi hari dari kebun lokal bebas pestisida. Berisi pakcoy, selada hijau, dan bayam segar siap olah.',
    price_idr: 16500,
    cost_price_idr: 12000,
    stock: 28,
    weight_gram: 500,
    unit: 'paket 500 gr',
    image_paths: ['/src/assets/images/product_sayur_hidroponik_segar_1795863247807.jpg'],
    image_url: '/src/assets/images/product_sayur_hidroponik_segar_1795863247807.jpg',
    estimated_delivery_text: 'Tiba < 60 menit',
    is_featured: true,
    is_active: true,
    avg_rating: 4.8,
    review_count: 19,
    sold_count: 92,
    created_at: NOW_ISO,
    updated_at: NOW_ISO,
  },
  {
    id: 'prod-bawang-merah',
    seller_id: DEMO_SELLER_ID,
    category_id: 'cat-sayur-bumbu',
    category_name: 'Sayur & Bumbu',
    venue_slug: 'pasar-inpres',
    name: 'Bawang Merah Brebes Pilihan',
    slug: 'bawang-merah-brebes-pilihan',
    description:
      'Bawang merah kering simpan dengan aroma kuat dan umbi padat, pas untuk tumisan, sambal, maupun bawang goreng.',
    price_idr: 22000,
    cost_price_idr: 18500,
    stock: 35,
    weight_gram: 500,
    unit: '500 gr',
    image_paths: ['/src/assets/images/product_bawang_merah_segar_1795863246008.jpg'],
    image_url: '/src/assets/images/product_bawang_merah_segar_1795863246008.jpg',
    estimated_delivery_text: 'Tiba 1–2 jam',
    is_featured: false,
    is_active: true,
    avg_rating: 4.8,
    review_count: 15,
    sold_count: 74,
    created_at: NOW_ISO,
    updated_at: NOW_ISO,
  },
  {
    id: 'prod-cabai-merah',
    seller_id: DEMO_SELLER_ID,
    category_id: 'cat-sayur-bumbu',
    category_name: 'Sayur & Bumbu',
    venue_slug: 'pasar-inpres',
    name: 'Cabai Merah Keriting Segar',
    slug: 'cabai-merah-keriting-segar',
    description:
      'Cabai merah keriting hasil panen petani lokal, warna merah cerah dan tingkat pedas mantap.',
    price_idr: 19500,
    cost_price_idr: 15500,
    stock: 30,
    weight_gram: 250,
    unit: '250 gr',
    image_paths: ['/src/assets/images/product_cabai_merah_keriting_1795863247300.jpg'],
    image_url: '/src/assets/images/product_cabai_merah_keriting_1795863247300.jpg',
    estimated_delivery_text: 'Tiba 1–2 jam',
    is_featured: false,
    is_active: true,
    avg_rating: 4.7,
    review_count: 12,
    sold_count: 68,
    created_at: NOW_ISO,
    updated_at: NOW_ISO,
  },
  {
    id: 'prod-dada-ayam',
    seller_id: DEMO_SELLER_ID,
    category_id: 'cat-daging-ikan',
    category_name: 'Daging, Ikan & Telur',
    venue_slug: 'pasar-inpres',
    name: 'Dada Ayam Fillet Segar',
    slug: 'dada-ayam-fillet-segar',
    description:
      'Dada ayam tanpa tulang dan kulit, diproses higienis dan dikemas dingin pada hari pemotongan.',
    price_idr: 32000,
    cost_price_idr: 27000,
    stock: 24,
    weight_gram: 500,
    unit: '500 gr',
    image_paths: ['/src/assets/images/product_dada_ayam_segar_1795863247106.jpg'],
    image_url: '/src/assets/images/product_dada_ayam_segar_1795863247106.jpg',
    estimated_delivery_text: 'Tiba < 60 menit',
    is_featured: true,
    is_active: true,
    avg_rating: 4.9,
    review_count: 26,
    sold_count: 112,
    created_at: NOW_ISO,
    updated_at: NOW_ISO,
  },
  {
    id: 'prod-telur-kampung',
    seller_id: DEMO_SELLER_ID,
    category_id: 'cat-daging-ikan',
    category_name: 'Daging, Ikan & Telur',
    venue_slug: 'pasar-inpres',
    name: 'Telur Ayam Kampung Isi 10',
    slug: 'telur-ayam-kampung-isi-10',
    description:
      'Telur ayam kampung segar dengan kuning telur pekat, dikemas tray aman anti pecah saat pengantaran COD.',
    price_idr: 29000,
    cost_price_idr: 24500,
    stock: 22,
    weight_gram: 550,
    unit: 'pack 10 butir',
    image_paths: ['/src/assets/images/product_telur_ayam_kampung_1795863246054.jpg'],
    image_url: '/src/assets/images/product_telur_ayam_kampung_1795863246054.jpg',
    estimated_delivery_text: 'Tiba 1–2 jam',
    is_featured: false,
    is_active: true,
    avg_rating: 4.9,
    review_count: 18,
    sold_count: 85,
    created_at: NOW_ISO,
    updated_at: NOW_ISO,
  },
  {
    id: 'prod-ikan-segar',
    seller_id: DEMO_SELLER_ID,
    category_id: 'cat-daging-ikan',
    category_name: 'Daging, Ikan & Telur',
    venue_slug: 'pasar-inpres',
    name: 'Ikan Kakap & Kembung Segar Pasar',
    slug: 'ikan-kakap-kembung-segar',
    description:
      'Ikan laut tangkapan segar harian dari lapak pasar ikan, dibersihkan sisik & isi perut sesuai permintaan.',
    price_idr: 45000,
    cost_price_idr: 38000,
    stock: 16,
    weight_gram: 1000,
    unit: '1 kg',
    image_paths: ['/src/assets/images/pasar_ikan_daging_1796096390545.jpg'],
    image_url: '/src/assets/images/pasar_ikan_daging_1796096390545.jpg',
    estimated_delivery_text: 'Tiba < 60 menit',
    is_featured: false,
    is_active: true,
    avg_rating: 4.8,
    review_count: 11,
    sold_count: 54,
    created_at: NOW_ISO,
    updated_at: NOW_ISO,
  },
  {
    id: 'prod-sneakers-mall',
    seller_id: DEMO_SELLER_ID,
    category_id: 'cat-fashion-mall',
    category_name: 'Fashion & Sepatu',
    venue_slug: 'mall',
    name: 'Sneakers Kasual Urban Low',
    slug: 'sneakers-kasual-urban-low',
    description:
      'Sneakers ringan berbahan kanvas breathable dengan sol karet empuk anti slip, nyaman untuk aktivitas harian.',
    price_idr: 249000,
    cost_price_idr: 195000,
    stock: 18,
    weight_gram: 750,
    unit: 'pasang',
    image_paths: ['/src/assets/images/mall_fashion_sneakers_1796029098613.jpg'],
    image_url: '/src/assets/images/mall_fashion_sneakers_1796029098613.jpg',
    estimated_delivery_text: 'Antar hari ini',
    variant_group_name: 'Ukuran',
    variants: [
      { id: 'var-snk-40', name: '40', price_idr: 249000, cost_price_idr: 195000, stock: 6, is_active: true },
      { id: 'var-snk-41', name: '41', price_idr: 249000, cost_price_idr: 195000, stock: 6, is_active: true },
      { id: 'var-snk-42', name: '42', price_idr: 249000, cost_price_idr: 195000, stock: 6, is_active: true },
    ],
    is_featured: true,
    is_active: true,
    avg_rating: 4.9,
    review_count: 21,
    sold_count: 63,
    created_at: NOW_ISO,
    updated_at: NOW_ISO,
  },
  {
    id: 'prod-powerbank-mall',
    seller_id: DEMO_SELLER_ID,
    category_id: 'cat-elektronik-mall',
    category_name: 'Gadget & Audio',
    venue_slug: 'mall',
    name: 'Powerbank Fast Charge 10000mAh',
    slug: 'powerbank-fast-charge-10000mah',
    description:
      'Powerbank slim USB-C PD 20W dengan indikator LED baterai akurat dan proteksi arus pendek.',
    price_idr: 165000,
    cost_price_idr: 130000,
    stock: 15,
    weight_gram: 260,
    unit: 'unit',
    image_paths: ['/src/assets/images/mall_gadget_powerbank_1796096390622.jpg'],
    image_url: '/src/assets/images/mall_gadget_powerbank_1796096390622.jpg',
    estimated_delivery_text: 'Antar hari ini',
    is_featured: false,
    is_active: true,
    avg_rating: 4.8,
    review_count: 14,
    sold_count: 41,
    created_at: NOW_ISO,
    updated_at: NOW_ISO,
  },
  {
    id: 'prod-skincare-mall',
    seller_id: DEMO_SELLER_ID,
    category_id: 'cat-skincare-mall',
    category_name: 'Skincare & Kecantikan',
    venue_slug: 'mall',
    name: 'Paket Skincare Bright & Hydrate BPOM',
    slug: 'paket-skincare-bright-hydrate',
    description:
      'Rangkaian facial wash, hydrating toner, dan serum niacinamide terdaftar BPOM untuk kulit lembap bercahaya.',
    price_idr: 185000,
    cost_price_idr: 142000,
    stock: 20,
    weight_gram: 400,
    unit: 'set 3 pcs',
    image_paths: ['/src/assets/images/mall_skincare_set_1796029100035.jpg'],
    image_url: '/src/assets/images/mall_skincare_set_1796029100035.jpg',
    estimated_delivery_text: 'Antar hari ini',
    is_featured: true,
    is_active: true,
    avg_rating: 4.9,
    review_count: 29,
    sold_count: 77,
    created_at: NOW_ISO,
    updated_at: NOW_ISO,
  },
  {
    id: 'prod-audio-mall',
    seller_id: DEMO_SELLER_ID,
    category_id: 'cat-elektronik-mall',
    category_name: 'Gadget & Audio',
    venue_slug: 'mall',
    name: 'Earbuds & Smart Audio Wireless',
    slug: 'earbuds-smart-audio-wireless',
    description:
      'Audio nirkabel Bluetooth 5.3 dengan bass jernih, mikrofon peredam bising, dan daya tahan hingga 24 jam.',
    price_idr: 215000,
    cost_price_idr: 168000,
    stock: 12,
    weight_gram: 180,
    unit: 'unit',
    image_paths: ['/src/assets/images/mall_smart_audio_1796029098960.jpg'],
    image_url: '/src/assets/images/mall_smart_audio_1796029098960.jpg',
    estimated_delivery_text: 'Antar hari ini',
    is_featured: false,
    is_active: true,
    avg_rating: 4.7,
    review_count: 9,
    sold_count: 32,
    created_at: NOW_ISO,
    updated_at: NOW_ISO,
  },
  {
    id: 'prod-thrift-denim',
    seller_id: DEMO_SELLER_ID,
    category_id: 'cat-thrift-pakaian',
    category_name: 'Thrift Pakaian',
    venue_slug: 'rombengan',
    name: 'Jaket Denim Vintage Cuci Bersih',
    slug: 'jaket-denim-vintage-cuci-bersih',
    description:
      'Jaket denim preloved kurasi pilihan, sudah dicuci wangi & disetrika uap, bahan tebal tanpa sobek.',
    price_idr: 85000,
    cost_price_idr: 55000,
    stock: 6,
    weight_gram: 650,
    unit: 'pcs',
    image_paths: ['/src/assets/images/rombengan_thrift_denim_1796029100782.jpg'],
    image_url: '/src/assets/images/rombengan_thrift_denim_1796029100782.jpg',
    estimated_delivery_text: 'Antar hari ini',
    variant_group_name: 'Ukuran',
    variants: [
      { id: 'var-dnm-m', name: 'M', price_idr: 85000, cost_price_idr: 55000, stock: 3, is_active: true },
      { id: 'var-dnm-l', name: 'L', price_idr: 85000, cost_price_idr: 55000, stock: 3, is_active: true },
    ],
    is_featured: true,
    is_active: true,
    avg_rating: 4.8,
    review_count: 13,
    sold_count: 28,
    created_at: NOW_ISO,
    updated_at: NOW_ISO,
  },
  {
    id: 'prod-tas-preloved',
    seller_id: DEMO_SELLER_ID,
    category_id: 'cat-preloved-tas',
    category_name: 'Tas & Sepatu Preloved',
    venue_slug: 'rombengan',
    name: 'Tas Selempang & Sepatu Preloved Kurasi',
    slug: 'tas-selempang-preloved-kurasi',
    description:
      'Koleksi tas harian preloved kondisi 90% mulus, resleting lancar, cocok untuk kuliah maupun jalan santai.',
    price_idr: 65000,
    cost_price_idr: 40000,
    stock: 8,
    weight_gram: 450,
    unit: 'pcs',
    image_paths: ['/src/assets/images/rombengan_tas_sepatu_1796096389423.jpg'],
    image_url: '/src/assets/images/rombengan_tas_sepatu_1796096389423.jpg',
    estimated_delivery_text: 'Antar hari ini',
    is_featured: false,
    is_active: true,
    avg_rating: 4.7,
    review_count: 7,
    sold_count: 19,
    created_at: NOW_ISO,
    updated_at: NOW_ISO,
  },
  {
    id: 'prod-minimarket-snack',
    seller_id: DEMO_SELLER_ID,
    category_id: 'cat-minuman-snack',
    category_name: 'Minuman & Camilan',
    venue_slug: 'mini-market',
    name: 'Paket Minuman Dingin & Camilan Keluarga',
    slug: 'paket-minuman-camilan-keluarga',
    description:
      'Paket hemat berisi minuman teh & isotonik dingin plus biskuit renyah dan keripik favorit.',
    price_idr: 38000,
    cost_price_idr: 31000,
    stock: 40,
    weight_gram: 1100,
    unit: 'paket',
    image_paths: ['/src/assets/images/minimarket_drinks_snacks_1796029101484.jpg'],
    image_url: '/src/assets/images/minimarket_drinks_snacks_1796029101484.jpg',
    estimated_delivery_text: 'Tiba < 45 menit',
    is_featured: true,
    is_active: true,
    avg_rating: 4.9,
    review_count: 22,
    sold_count: 105,
    created_at: NOW_ISO,
    updated_at: NOW_ISO,
  },
  {
    id: 'prod-kebersihan-rumah',
    seller_id: DEMO_SELLER_ID,
    category_id: 'cat-kebersihan',
    category_name: 'Kebersihan Rumah',
    venue_slug: 'mini-market',
    name: 'Paket Kebersihan Rumah (Deterjen & Sabun)',
    slug: 'paket-kebersihan-rumah',
    description:
      'Stok bulanan kebersihan rumah: deterjen cair 750ml, pencuci piring jeruk nipis, dan pembersih lantai.',
    price_idr: 44500,
    cost_price_idr: 37000,
    stock: 25,
    weight_gram: 1800,
    unit: 'paket',
    image_paths: ['/src/assets/images/minimarket_kebersihan_1796096389559.jpg'],
    image_url: '/src/assets/images/minimarket_kebersihan_1796096389559.jpg',
    estimated_delivery_text: 'Tiba 1–2 jam',
    is_featured: false,
    is_active: true,
    avg_rating: 4.8,
    review_count: 10,
    sold_count: 49,
    created_at: NOW_ISO,
    updated_at: NOW_ISO,
  },
  {
    id: 'prod-kios-sembako',
    seller_id: DEMO_SELLER_ID,
    category_id: 'cat-kios-sembako',
    category_name: 'Sembako Eceran',
    venue_slug: 'kios',
    name: 'Paket Sembako Kios Harian (Gula & Minyak)',
    slug: 'paket-sembako-kios-harian',
    description:
      'Kebutuhan dapur praktis: minyak goreng kemasan 1 liter, gula pasir putih 1 kg, dan kopi bubuk saset.',
    price_idr: 39500,
    cost_price_idr: 34000,
    stock: 32,
    weight_gram: 2100,
    unit: 'paket',
    image_paths: ['/src/assets/images/kios_sembako_harian_1796029100594.jpg'],
    image_url: '/src/assets/images/kios_sembako_harian_1796029100594.jpg',
    estimated_delivery_text: 'Tiba < 45 menit',
    is_featured: true,
    is_active: true,
    avg_rating: 4.9,
    review_count: 31,
    sold_count: 134,
    created_at: NOW_ISO,
    updated_at: NOW_ISO,
  },
  {
    id: 'prod-ayam-bakar',
    seller_id: DEMO_SELLER_ID,
    category_id: 'cat-kuliner-lauk',
    category_name: 'Lauk & Jajanan',
    venue_slug: 'kuliner',
    name: 'Paket Nasi Ayam Bakar Madu + Sambal',
    slug: 'paket-nasi-ayam-bakar-madu',
    description:
      'Ayam bakar bumbu madu gurih manis dengan nasi hangat, lalapan segar, tahu tempe, dan sambal terasi.',
    price_idr: 25000,
    cost_price_idr: 17000,
    stock: 30,
    weight_gram: 450,
    unit: 'porsi',
    image_paths: ['/src/assets/images/kuliner_ayam_bakar_1796096389342.jpg'],
    image_url: '/src/assets/images/kuliner_ayam_bakar_1796096389342.jpg',
    estimated_delivery_text: 'Tiba 30–45 menit',
    variant_group_name: 'Level Sambal',
    variants: [
      { id: 'var-ab-sedang', name: 'Sambal Sedang', price_idr: 25000, cost_price_idr: 17000, stock: 15, is_active: true },
      { id: 'var-ab-pedas', name: 'Sambal Ekstra Pedas', price_idr: 25000, cost_price_idr: 17000, stock: 15, is_active: true },
    ],
    is_featured: true,
    is_active: true,
    avg_rating: 4.9,
    review_count: 42,
    sold_count: 196,
    created_at: NOW_ISO,
    updated_at: NOW_ISO,
  },
  {
    id: 'prod-jajanan-pasar',
    seller_id: DEMO_SELLER_ID,
    category_id: 'cat-kuliner-lauk',
    category_name: 'Lauk & Jajanan',
    venue_slug: 'kuliner',
    name: 'Kotak Jajanan Pasar Tradisional Isi 8',
    slug: 'kotak-jajanan-pasar-isi-8',
    description:
      'Aneka kue basah buatan pagi hari: klepon, lemper ayam, risoles mayo, dan kue lapis legit dalam satu kotak.',
    price_idr: 24000,
    cost_price_idr: 16500,
    stock: 20,
    weight_gram: 400,
    unit: 'kotak 8 pcs',
    image_paths: ['/src/assets/images/kuliner_jajanan_pasar_1796096389127.jpg'],
    image_url: '/src/assets/images/kuliner_jajanan_pasar_1796096389127.jpg',
    estimated_delivery_text: 'Tiba 30–45 menit',
    is_featured: false,
    is_active: true,
    avg_rating: 4.8,
    review_count: 17,
    sold_count: 88,
    created_at: NOW_ISO,
    updated_at: NOW_ISO,
  },
];

const SEED_REVIEWS: ProductReview[] = [
  {
    id: 'rev-1',
    product_id: 'prod-beras-pandan',
    reviewer_name: 'Ibu Sari',
    rating: 5,
    comment: 'Berasnya wangi dan pulen banget saat dimasak. Kurir COD juga datang tepat waktu.',
    verified_purchase: true,
    created_at: NOW_ISO,
    updated_at: NOW_ISO,
  },
  {
    id: 'rev-2',
    product_id: 'prod-ayam-bakar',
    reviewer_name: 'Rizky Pratama',
    rating: 5,
    comment: 'Bumbu ayam bakarnya meresap, masih hangat waktu sampai rumah.',
    verified_purchase: true,
    created_at: NOW_ISO,
    updated_at: NOW_ISO,
  },
];

interface MockStoreState {
  profile: Profile | null;
  categories: Category[];
  products: Product[];
  addresses: Address[];
  orders: Order[];
  reviews: ProductReview[];
}

function createInitialState(): MockStoreState {
  return {
    profile: null,
    categories: SEED_CATEGORIES.map((c) => ({ ...c })),
    products: SEED_PRODUCTS.map((p) => ({
      ...p,
      image_paths: p.image_paths ? [...p.image_paths] : [],
      variants: p.variants ? p.variants.map((v) => ({ ...v })) : undefined,
    })),
    addresses: [],
    orders: [],
    reviews: SEED_REVIEWS.map((r) => ({ ...r })),
  };
}

let memoryState: MockStoreState | null = null;

function readState(): MockStoreState {
  if (memoryState) return memoryState;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<MockStoreState>;
        memoryState = {
          profile: parsed.profile ?? null,
          categories:
            Array.isArray(parsed.categories) && parsed.categories.length > 0
              ? parsed.categories
              : SEED_CATEGORIES.map((c) => ({ ...c })),
          products:
            Array.isArray(parsed.products) && parsed.products.length > 0
              ? parsed.products
              : SEED_PRODUCTS.map((p) => ({ ...p })),
          addresses: Array.isArray(parsed.addresses) ? parsed.addresses : [],
          orders: Array.isArray(parsed.orders) ? parsed.orders : [],
          reviews: Array.isArray(parsed.reviews) ? parsed.reviews : [...SEED_REVIEWS],
        };
        return memoryState;
      }
    } catch {
      // Ignore storage error and use fresh state
    }
  }
  memoryState = createInitialState();
  return memoryState;
}

function writeState(next: MockStoreState): void {
  memoryState = next;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  }
}

function emitMockAuthChange(event: 'SIGNED_IN' | 'SIGNED_OUT'): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(MOCK_AUTH_CHANGE_EVENT, { detail: { event } })
    );
  }
}

export function mockSignIn(email: string, fullName?: string): Profile {
  const cleanEmail = email.trim().toLowerCase() || 'pembeli@pasarlokal.id';
  const role: 'buyer' | 'admin' = cleanEmail.includes('admin') ? 'admin' : 'buyer';
  const state = readState();
  const now = new Date().toISOString();
  const profile: Profile = {
    id: role === 'admin' ? DEMO_SELLER_ID : `buyer-${cleanEmail.replace(/[^a-z0-9]/g, '-')}`,
    email: cleanEmail,
    full_name:
      (fullName || '').trim() ||
      (role === 'admin' ? 'Admin Pasar Lokal' : cleanEmail.split('@')[0] || 'Pembeli Lokal'),
    phone: state.profile?.phone || '081234567890',
    role,
    created_at: state.profile?.created_at || now,
    updated_at: now,
  };

  const defaultAddr: Address[] =
    state.addresses.length > 0
      ? state.addresses
      : [
          {
            id: 'addr-demo-1',
            user_id: profile.id,
            recipient_name: profile.full_name,
            phone: profile.phone,
            province: 'Jawa Tengah',
            city: 'Kabupaten Layanan',
            district: 'Kecamatan Kota',
            postal_code: '50111',
            address_detail: 'Jl. Merdeka No. 12, RT 02 / RW 04',
            regency: 'Kabupaten Layanan',
            street_address: 'Jl. Merdeka No. 12, RT 02 / RW 04',
          },
        ];

  writeState({
    ...state,
    profile,
    addresses: defaultAddr,
  });
  emitMockAuthChange('SIGNED_IN');
  return profile;
}

export function mockSignOut(): void {
  const state = readState();
  writeState({
    ...state,
    profile: null,
  });
  emitMockAuthChange('SIGNED_OUT');
}

export const mockStore = {
  listCategories(): Category[] {
    return readState().categories.filter((c) => c.is_active);
  },

  listProducts(categorySlug = '', search = ''): Product[] {
    const state = readState();
    const catMap = new Map(state.categories.map((c) => [c.id, c]));
    let targetCategoryId: string | null = null;
    if (categorySlug) {
      const matched = state.categories.find((c) => c.slug === categorySlug);
      if (!matched) return [];
      targetCategoryId = matched.id;
    }

    let list = state.products
      .filter((p) => p.is_active)
      .map((p) => {
        const cat = p.category_id ? catMap.get(p.category_id) : undefined;
        return {
          ...p,
          category_name: p.category_name || cat?.name || '',
          venue_slug: p.venue_slug || cat?.venue_slug,
        };
      });

    if (targetCategoryId) {
      list = list.filter((p) => p.category_id === targetCategoryId);
    }

    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          (p.category_name || '').toLowerCase().includes(q)
      );
    }

    return list;
  },

  getMe(): Profile | null {
    return readState().profile;
  },

  updateMe(body: { full_name: string; phone: string }): Profile {
    const state = readState();
    if (!state.profile) {
      throw new Error('Silakan masuk terlebih dahulu untuk melanjutkan.');
    }
    const updated: Profile = {
      ...state.profile,
      full_name: body.full_name.trim(),
      phone: body.phone.trim(),
      updated_at: new Date().toISOString(),
    };
    writeState({ ...state, profile: updated });
    return updated;
  },

  listAddresses(): Address[] {
    const state = readState();
    if (!state.profile) return [];
    return state.addresses.filter(
      (a) => !a.user_id || a.user_id === state.profile?.id
    );
  },

  createAddress(body: Omit<Address, 'id'>): Address {
    const state = readState();
    if (!state.profile) {
      throw new Error('Silakan masuk terlebih dahulu untuk melanjutkan.');
    }
    const city = (body.city || body.regency || '').trim();
    const detail = (body.address_detail || body.street_address || '').trim();
    const created: Address = {
      id: `addr-${Date.now().toString(36)}`,
      user_id: state.profile.id,
      recipient_name: body.recipient_name.trim(),
      phone: body.phone.trim(),
      province: body.province.trim(),
      city,
      district: body.district.trim(),
      postal_code: (body.postal_code || '').trim(),
      address_detail: detail,
      regency: city,
      street_address: detail,
    };
    writeState({ ...state, addresses: [created, ...state.addresses] });
    return created;
  },

  updateAddress(id: string, body: Omit<Address, 'id'>): Address {
    const state = readState();
    const city = (body.city || body.regency || '').trim();
    const detail = (body.address_detail || body.street_address || '').trim();
    let updated: Address | null = null;
    const addresses = state.addresses.map((a) => {
      if (a.id !== id) return a;
      updated = {
        ...a,
        recipient_name: body.recipient_name.trim(),
        phone: body.phone.trim(),
        province: body.province.trim(),
        city,
        district: body.district.trim(),
        postal_code: (body.postal_code || '').trim(),
        address_detail: detail,
        regency: city,
        street_address: detail,
      };
      return updated;
    });
    if (!updated) {
      throw new Error('Alamat tidak ditemukan.');
    }
    writeState({ ...state, addresses });
    return updated;
  },

  deleteAddress(id: string): void {
    const state = readState();
    writeState({
      ...state,
      addresses: state.addresses.filter((a) => a.id !== id),
    });
  },

  createOrder(payload: {
    seller_id: string;
    items: { product_id: string; variant_id?: string; quantity: number }[];
    address: {
      recipient_name: string;
      phone: string;
      province: string;
      city: string;
      district: string;
      postal_code: string;
      address_detail: string;
    };
    courier_note: string;
  }): Order {
    const state = readState();
    if (!state.profile) {
      throw new Error('Silakan masuk terlebih dahulu untuk melanjutkan.');
    }
    const orderId = `ord-${Date.now().toString(36)}`;
    const orderNumber = `PL-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${Math.floor(
      100 + Math.random() * 900
    )}`;
    const now = new Date().toISOString();

    const nextProducts = state.products.map((p) => ({
      ...p,
      variants: p.variants ? p.variants.map((v) => ({ ...v })) : undefined,
    }));

    const orderItems: OrderItem[] = payload.items.map((reqItem, idx) => {
      const prod = nextProducts.find((p) => p.id === reqItem.product_id);
      if (!prod) {
        throw new Error('Produk tidak ditemukan.');
      }
      const qty = Math.max(1, Math.floor(reqItem.quantity));
      let price = prod.price_idr;
      let costPrice = prod.cost_price_idr;
      let variantName: string | undefined;

      if (reqItem.variant_id && prod.variants) {
        const variant = prod.variants.find((v) => v.id === reqItem.variant_id);
        if (variant) {
          if (variant.stock < qty) {
            throw new Error(`Stok ${prod.name} (${variant.name}) tidak mencukupi.`);
          }
          variant.stock -= qty;
          prod.stock = prod.variants.reduce((s, v) => s + v.stock, 0);
          price = variant.price_idr;
          costPrice = variant.cost_price_idr;
          variantName = variant.name;
        }
      } else {
        if (prod.stock < qty) {
          throw new Error(`Stok ${prod.name} tidak mencukupi.`);
        }
        prod.stock -= qty;
      }

      prod.sold_count = (prod.sold_count || 0) + qty;

      return {
        id: `oi-${Date.now().toString(36)}-${idx}`,
        order_id: orderId,
        product_id: prod.id,
        qty,
        quantity: qty,
        variant_id: reqItem.variant_id,
        variant_name_snapshot: variantName,
        product_name_snapshot: prod.name,
        product_image_snapshot: prod.image_url,
        unit_snapshot: prod.unit,
        price_idr_snapshot: price,
        cost_price_idr_snapshot: costPrice,
        subtotal_idr: price * qty,
      };
    });

    const subtotal = orderItems.reduce((sum, it) => sum + it.subtotal_idr, 0);
    const shippingFee = 0;
    const newOrder: Order = {
      id: orderId,
      order_number: orderNumber,
      user_id: state.profile.id,
      seller_id: payload.seller_id || DEMO_SELLER_ID,
      status: 'baru',
      tracking_number: null,
      recipient_name: payload.address.recipient_name.trim(),
      recipient_phone: payload.address.phone.trim(),
      province: payload.address.province.trim(),
      regency: payload.address.city.trim(),
      city: payload.address.city.trim(),
      district: payload.address.district.trim(),
      village: payload.address.postal_code.trim(),
      postal_code: payload.address.postal_code.trim(),
      street_address: payload.address.address_detail.trim(),
      address_detail: payload.address.address_detail.trim(),
      house_number: '',
      landmark: '',
      latitude: null,
      longitude: null,
      courier_note: payload.courier_note.trim(),
      notes: payload.courier_note.trim(),
      route_distance_km: null,
      shipping_status: 'calculated',
      shipping_note: '',
      subtotal_idr: subtotal,
      shipping_fee_idr: shippingFee,
      total_cod_idr: subtotal + shippingFee,
      cod_confirmed: true,
      cancel_reason: '',
      created_at: now,
      updated_at: now,
      items: orderItems,
      order_items: orderItems,
      history: [
        {
          id: `hist-${Date.now().toString(36)}`,
          order_id: orderId,
          old_status: '',
          new_status: 'baru',
          actor_email: state.profile.email,
          actor_role: 'buyer',
          note: 'Pesanan COD dibuat oleh pembeli.',
          created_at: now,
        },
      ],
    };

    writeState({
      ...state,
      products: nextProducts,
      orders: [newOrder, ...state.orders],
    });

    emitTransactionSyncEvent({
      type: 'order_created',
      roleTarget: 'all',
      orderId: newOrder.id,
      orderNumber: newOrder.order_number,
    });

    return newOrder;
  },

  listMyOrders(): Order[] {
    const state = readState();
    if (!state.profile) return [];
    return state.orders.filter((o) => o.user_id === state.profile?.id);
  },

  getMyOrder(id: string): Order {
    const state = readState();
    const found = state.orders.find(
      (o) => o.id === id && (!state.profile || o.user_id === state.profile.id)
    );
    if (!found) {
      throw new Error('Pesanan tidak ditemukan.');
    }
    return found;
  },

  cancelMyOrder(id: string): Order {
    const state = readState();
    const target = state.orders.find((o) => o.id === id);
    if (!target) {
      throw new Error('Pesanan tidak ditemukan.');
    }
    if (target.status !== 'baru' && target.status !== 'dikonfirmasi') {
      throw new Error('Pesanan yang sudah diantar atau selesai tidak dapat dibatalkan.');
    }
    const now = new Date().toISOString();
    const nextProducts = state.products.map((p) => ({
      ...p,
      variants: p.variants ? p.variants.map((v) => ({ ...v })) : undefined,
    }));
    for (const item of target.items || target.order_items || []) {
      const prod = nextProducts.find((p) => p.id === item.product_id);
      if (prod) {
        if (item.variant_id && prod.variants) {
          const v = prod.variants.find((vr) => vr.id === item.variant_id);
          if (v) v.stock += item.quantity;
          prod.stock = prod.variants.reduce((s, vr) => s + vr.stock, 0);
        } else {
          prod.stock += item.quantity;
        }
        prod.sold_count = Math.max(0, (prod.sold_count || 0) - item.quantity);
      }
    }

    const updatedOrder: Order = {
      ...target,
      status: 'dibatalkan',
      cancel_reason: 'Dibatalkan oleh pembeli',
      updated_at: now,
    };

    writeState({
      ...state,
      products: nextProducts,
      orders: state.orders.map((o) => (o.id === id ? updatedOrder : o)),
    });

    emitTransactionSyncEvent({
      type: 'order_updated',
      roleTarget: 'all',
      orderId: updatedOrder.id,
      orderNumber: updatedOrder.order_number,
    });
    return updatedOrder;
  },

  listProductReviews(productId: string): ProductReviewListResponse {
    const items = readState().reviews.filter((r) => r.product_id === productId);
    const ratingCounts: Record<string, number> = { '5': 0, '4': 0, '3': 0, '2': 0, '1': 0 };
    let sum = 0;
    for (const r of items) {
      const star = String(Math.min(5, Math.max(1, Math.round(r.rating))));
      ratingCounts[star] = (ratingCounts[star] || 0) + 1;
      sum += r.rating;
    }
    return {
      summary: {
        average_rating: items.length > 0 ? Math.round((sum / items.length) * 10) / 10 : 0,
        total_reviews: items.length,
        rating_counts: ratingCounts,
      },
      items,
    };
  },

  getProductReviewEligibility(
    productId: string,
    specificOrderId?: string
  ): ReviewEligibilityResponse {
    const state = readState();
    if (!state.profile) {
      return {
        can_review: false,
        has_completed_order: false,
        reason: 'Masuk terlebih dahulu untuk menulis ulasan.',
      };
    }

    const completedOrders = state.orders.filter((ord) => {
      if (ord.user_id !== state.profile?.id || ord.status !== 'selesai') return false;
      if (specificOrderId && ord.id !== specificOrderId) return false;
      return (ord.items || ord.order_items || []).some((it) => it.product_id === productId);
    });

    if (completedOrders.length === 0) {
      return {
        can_review: false,
        has_completed_order: false,
        reason: 'Ulasan hanya dapat ditulis setelah pesanan berstatus selesai.',
      };
    }

    const existingList = state.reviews.filter(
      (r) =>
        r.product_id === productId &&
        completedOrders.some((o) => o.id === r.order_id)
    );
    const reviewedOrderIds = new Set(existingList.map((r) => r.order_id));
    const unreviewedOrder = completedOrders.find((o) => !reviewedOrderIds.has(o.id));

    if (!unreviewedOrder) {
      return {
        can_review: false,
        has_completed_order: true,
        already_reviewed: true,
        remaining_review_quota: 0,
        existing_review: existingList[0],
        reason: 'Anda sudah memberikan ulasan untuk pesanan selesai produk ini.',
      };
    }

    return {
      can_review: true,
      has_completed_order: true,
      eligible_order_id: unreviewedOrder.id,
      already_reviewed: existingList.length > 0,
      remaining_review_quota: completedOrders.length - existingList.length,
    };
  },

  getOrderReviewedProductIds(orderId: string): string[] {
    const state = readState();
    if (!state.profile) return [];
    return Array.from(
      new Set(
        state.reviews
          .filter((r) => r.order_id === orderId)
          .map((r) => r.product_id)
      )
    );
  },

  submitProductReview(
    productId: string,
    body: {
      order_id?: string;
      rating: number;
      comment: string;
      image_paths?: string[];
      photos?: string[];
    }
  ): ProductReview {
    const state = readState();
    if (!state.profile) {
      throw new Error('Silakan masuk terlebih dahulu.');
    }
    let targetOrderId = body.order_id;
    if (!targetOrderId) {
      const elig = this.getProductReviewEligibility(productId);
      if (!elig.can_review || !elig.eligible_order_id) {
        throw new Error(
          elig.reason || 'Ulasan hanya tersedia untuk pesanan berstatus selesai.'
        );
      }
      targetOrderId = elig.eligible_order_id;
    }

    const rawPaths = body.image_paths || body.photos || [];
    const relativePaths = rawPaths
      .map((item) => toRelativeImagePath(item))
      .filter(Boolean)
      .slice(0, 3);
    const now = new Date().toISOString();

    const newReview: ProductReview = {
      id: `rev-${Date.now().toString(36)}`,
      product_id: productId,
      order_id: targetOrderId,
      user_id: state.profile.id,
      reviewer_name: state.profile.full_name || 'Pembeli Terverifikasi',
      rating: Math.min(5, Math.max(1, Math.round(body.rating))),
      comment: body.comment.trim(),
      image_paths: relativePaths,
      photos: relativePaths.map((p) => resolveImageUrl(p)).filter(Boolean),
      verified_purchase: true,
      created_at: now,
      updated_at: now,
    };

    const nextReviews = [newReview, ...state.reviews];
    const prodReviews = nextReviews.filter((r) => r.product_id === productId);
    const avg =
      Math.round(
        (prodReviews.reduce((s, r) => s + r.rating, 0) / prodReviews.length) * 10
      ) / 10;

    const nextProducts = state.products.map((p) =>
      p.id === productId
        ? { ...p, avg_rating: avg, review_count: prodReviews.length }
        : p
    );

    writeState({
      ...state,
      reviews: nextReviews,
      products: nextProducts,
    });

    return newReview;
  },

  adminDashboard(): AdminDashboardSummary {
    const state = readState();
    const pendingOrders = state.orders.filter((o) => o.status === 'baru');
    const activeOrders = state.orders.filter(
      (o) => o.status === 'dikonfirmasi' || o.status === 'diantar'
    );
    const completedOrders = state.orders.filter((o) => o.status === 'selesai');
    const completedSales = completedOrders.reduce((s, o) => s + o.total_cod_idr, 0);
    const lowStockCount = state.products.filter((p) => p.is_active && p.stock <= 5).length;

    return {
      pending_orders_count: pendingOrders.length,
      active_orders_count: activeOrders.length,
      completed_sales_idr: completedSales,
      completed_profit_idr: completedSales,
      low_stock_count: lowStockCount,
    };
  },

  adminListOrders(): Order[] {
    return readState().orders;
  },

  adminUpdateOrderStatus(
    id: string,
    status: OrderStatus,
    trackingNumber?: string | null
  ): Order {
    const state = readState();
    const found = state.orders.find((o) => o.id === id);
    if (!found) {
      throw new Error('Pesanan tidak ditemukan.');
    }
    const updated: Order = {
      ...found,
      status,
      tracking_number:
        trackingNumber !== undefined
          ? trackingNumber
            ? trackingNumber.trim()
            : null
          : found.tracking_number,
      updated_at: new Date().toISOString(),
    };
    writeState({
      ...state,
      orders: state.orders.map((o) => (o.id === id ? updated : o)),
    });
    emitTransactionSyncEvent({
      type: 'order_updated',
      roleTarget: 'all',
      orderId: updated.id,
      orderNumber: updated.order_number,
    });
    return updated;
  },

  adminListProducts(): Product[] {
    const state = readState();
    const catMap = new Map(state.categories.map((c) => [c.id, c]));
    return state.products.map((p) => {
      const cat = p.category_id ? catMap.get(p.category_id) : undefined;
      return {
        ...p,
        category_name: p.category_name || cat?.name || '',
        venue_slug: p.venue_slug || cat?.venue_slug,
      };
    });
  },

  adminCreateProduct(p: {
    category_id: string | null;
    venue_slug?: string;
    name: string;
    slug?: string;
    description: string;
    price_idr: number;
    cost_price_idr?: number;
    stock: number;
    weight_gram?: number;
    unit?: string;
    image_paths?: string[];
    image_url?: string;
    estimated_delivery_text?: string;
    is_featured?: boolean;
    is_active: boolean;
    variant_group_name?: string;
    variant_note?: string;
    variants?: Product['variants'];
  }): Product {
    const state = readState();
    const cat = p.category_id
      ? state.categories.find((c) => c.id === p.category_id)
      : undefined;
    const rawPaths =
      p.image_paths && p.image_paths.length > 0
        ? p.image_paths
        : p.image_url
        ? [p.image_url]
        : [];
    const primaryUrl = rawPaths[0] ? resolveImageUrl(rawPaths[0]) : '';
    const now = new Date().toISOString();
    const created: Product = {
      id: `prod-${Date.now().toString(36)}`,
      seller_id: DEMO_SELLER_ID,
      category_id: p.category_id || null,
      category_name: cat?.name || '',
      venue_slug: p.venue_slug || cat?.venue_slug,
      name: p.name.trim(),
      slug:
        (p.slug || '').trim() ||
        p.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, ''),
      description: (p.description || '').trim(),
      price_idr: Math.max(0, Math.round(Number(p.price_idr) || 0)),
      cost_price_idr: p.cost_price_idr,
      stock: Math.max(0, Math.floor(Number(p.stock) || 0)),
      weight_gram: p.weight_gram,
      unit: p.unit || 'pcs',
      image_paths: rawPaths,
      image_url: primaryUrl,
      estimated_delivery_text: p.estimated_delivery_text,
      variant_group_name: p.variant_group_name,
      variant_note: p.variant_note,
      variants: p.variants,
      is_featured: Boolean(p.is_featured),
      is_active: p.is_active !== false,
      sold_count: 0,
      created_at: now,
      updated_at: now,
    };
    writeState({ ...state, products: [created, ...state.products] });
    return created;
  },

  adminUpdateProduct(
    id: string,
    p: {
      category_id: string | null;
      venue_slug?: string;
      name: string;
      slug?: string;
      description: string;
      price_idr: number;
      cost_price_idr?: number;
      stock: number;
      weight_gram?: number;
      unit?: string;
      image_paths?: string[];
      image_url?: string;
      estimated_delivery_text?: string;
      is_featured?: boolean;
      is_active: boolean;
      variant_group_name?: string;
      variant_note?: string;
      variants?: Product['variants'];
    }
  ): Product {
    const state = readState();
    const cat = p.category_id
      ? state.categories.find((c) => c.id === p.category_id)
      : undefined;
    const rawPaths =
      p.image_paths && p.image_paths.length > 0
        ? p.image_paths
        : p.image_url
        ? [p.image_url]
        : [];
    const primaryUrl = rawPaths[0] ? resolveImageUrl(rawPaths[0]) : '';
    let updated: Product | null = null;
    const products = state.products.map((existing) => {
      if (existing.id !== id) return existing;
      updated = {
        ...existing,
        category_id: p.category_id || null,
        category_name: cat?.name || existing.category_name || '',
        venue_slug: p.venue_slug || cat?.venue_slug || existing.venue_slug,
        name: p.name.trim(),
        slug: (p.slug || '').trim() || existing.slug,
        description: (p.description || '').trim(),
        price_idr: Math.max(0, Math.round(Number(p.price_idr) || 0)),
        cost_price_idr: p.cost_price_idr ?? existing.cost_price_idr,
        stock: Math.max(0, Math.floor(Number(p.stock) || 0)),
        weight_gram: p.weight_gram ?? existing.weight_gram,
        unit: p.unit || existing.unit,
        image_paths: rawPaths,
        image_url: primaryUrl || existing.image_url,
        estimated_delivery_text: p.estimated_delivery_text,
        variant_group_name: p.variant_group_name,
        variant_note: p.variant_note,
        variants: p.variants,
        is_featured: p.is_featured ?? existing.is_featured,
        is_active: p.is_active !== false,
        updated_at: new Date().toISOString(),
      };
      return updated;
    });
    if (!updated) {
      throw new Error('Produk tidak ditemukan.');
    }
    writeState({ ...state, products });
    return updated;
  },

  adminDeleteProduct(id: string): void {
    const state = readState();
    writeState({
      ...state,
      products: state.products.filter((p) => p.id !== id),
    });
  },

  adminListCategories(): Category[] {
    return readState().categories;
  },

  adminCreateCategory(payload: Omit<Category, 'id'>): Category {
    const state = readState();
    const created: Category = {
      ...payload,
      id: `cat-${Date.now().toString(36)}`,
      name: payload.name.trim(),
      slug: payload.slug.trim(),
      icon_name: payload.icon_name || 'package',
      sort_order: payload.sort_order || state.categories.length + 1,
      is_active: payload.is_active !== false,
    };
    writeState({ ...state, categories: [...state.categories, created] });
    return created;
  },

  adminUpdateCategory(id: string, payload: Omit<Category, 'id'>): Category {
    const state = readState();
    let updated: Category | null = null;
    const categories = state.categories.map((c) => {
      if (c.id !== id) return c;
      updated = {
        ...c,
        ...payload,
        name: payload.name.trim(),
        slug: payload.slug.trim(),
      };
      return updated;
    });
    if (!updated) {
      throw new Error('Kategori tidak ditemukan.');
    }
    writeState({ ...state, categories });
    return updated;
  },

  adminDeleteCategory(id: string): void {
    const state = readState();
    writeState({
      ...state,
      categories: state.categories.filter((c) => c.id !== id),
    });
  },
};
