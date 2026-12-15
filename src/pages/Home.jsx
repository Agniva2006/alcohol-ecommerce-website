import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, MapPin, Sparkles } from 'lucide-react';
import ProductCard from '../components/product/ProductCard';
import api from '../api';
import useProductStore from '../store/productStore';

function useOnScreen(ref, threshold = 0.1) {
  const [isVisible, setIsVisible] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) setIsVisible(true); },
      { threshold }
    );
    const current = ref.current;
    if (current) observer.observe(current);
    return () => { if (current) observer.unobserve(current); };
  }, [ref, threshold]);
  return isVisible;
}

function AnimatedSection({ children, className = '', delay = 0 }) {
  const ref = useRef(null);
  const isVisible = useOnScreen(ref);
  return (
    <div
      ref={ref}
      className={`transition-all duration-700 ${isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'} ${className}`}
      style={{ transitionDelay: `${delay}ms` }}
    >
      {children}
    </div>
  );
}

export default function Home() {
  const [activeCategory, setActiveCategory] = useState(null);
  const [realStores, setRealStores] = useState([]);
  const [categories, setCategories] = useState([]);
  const [aiPicks, setAiPicks] = useState([]);
  const [storesLoading, setStoresLoading] = useState(true);
  const [storesError, setStoresError] = useState(false);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [categoriesError, setCategoriesError] = useState(false);
  const apiProducts = useProductStore((s) => s.products);
  const productsLoading = useProductStore((s) => s.isLoading);
  const productsError = useProductStore((s) => s.error);
  const fetchProducts = useProductStore((s) => s.fetchProducts);
  const categoryScrollRef = useRef(null);

  useEffect(() => {
    // Fetch nearby shops from backend (e.g. JGEC location)
    api.get('/shops/nearby?lat=26.5410&lng=88.7122&radius=6')
      .then((res) => setRealStores(Array.isArray(res.data) ? res.data : []))
      .catch((err) => { console.error('Failed to fetch shops:', err); setStoresError(true); })
      .finally(() => setStoresLoading(false));

    // Live categories with real counts from the catalog
    api.get('/categories')
      .then((res) => setCategories(Array.isArray(res.data) ? res.data : []))
      .catch((err) => { console.error('Failed to fetch categories:', err); setCategoriesError(true); })
      .finally(() => setCategoriesLoading(false));

    // AI-curated picks
    api.get('/ai/recommendations?occasion=celebration&limit=4')
      .then(res => setAiPicks(res.data.recommendations || []))
      .catch(() => setAiPicks([]));
  }, []);

  const trendingProducts = apiProducts.filter(p => p.featured);
  const displayTrending = (trendingProducts.length ? trendingProducts : apiProducts).slice(0, 4);
  const filteredProducts = activeCategory
    ? apiProducts.filter(p => p.category === activeCategory)
    : apiProducts;

  return (
    <div className="min-h-screen">
      {/* ─── Hero Banner ───────────────────────────────────────────── */}
      <section className="relative gradient-hero overflow-hidden">
        {/* Decorative floating circles */}
        <div className="absolute top-10 left-10 w-64 h-64 rounded-full bg-white opacity-[0.04] animate-bounce-subtle" />
        <div className="absolute -top-20 right-20 w-96 h-96 rounded-full bg-accent opacity-[0.06]" style={{ animationDelay: '0.5s' }} />
        <div className="absolute bottom-10 right-1/4 w-48 h-48 rounded-full bg-white opacity-[0.03] animate-bounce-subtle" style={{ animationDelay: '1s' }} />
        <div className="absolute top-1/2 left-1/3 w-32 h-32 rounded-full bg-accent opacity-[0.05]" />
        <div className="absolute -bottom-16 -left-16 w-72 h-72 rounded-full bg-primary-400 opacity-[0.08]" />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-24 lg:py-32">
          <div className="max-w-2xl animate-fade-in">
            <span className="inline-block bg-accent/20 text-accent text-sm font-semibold px-4 py-1.5 rounded-full mb-6 backdrop-blur-sm border border-accent/20">
              Browse the collection
            </span>
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-display font-bold text-white leading-tight mb-4">
              Find your next favorite bottle
            </h1>
            <p className="text-lg sm:text-xl text-primary-200 mb-8 max-w-lg">
              Browse bottles from nearby stores. Availability and delivery coverage are confirmed at checkout.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link
                to="/search"
                className="inline-flex items-center gap-2 bg-accent hover:bg-accent-600 text-dark font-bold px-8 py-4 rounded-xl transition-all duration-300 hover:shadow-lg hover:shadow-accent/20 hover:-translate-y-0.5 text-lg"
              >
                Shop Now
                <ArrowRight className="w-5 h-5" />
              </Link>
              <Link
                to="/ai-sommelier"
                className="inline-flex items-center gap-2 bg-white/10 backdrop-blur-sm border border-white/30 text-white font-semibold px-6 py-4 rounded-xl transition-all duration-300 hover:bg-white/20 hover:-translate-y-0.5 text-lg"
              >
                <Sparkles className="w-5 h-5 text-accent" />
                Ask AI Sommelier
              </Link>
            </div>
          </div>
        </div>

        {/* Bottom gradient fade */}
        <div className="absolute bottom-0 left-0 right-0 h-16 bg-gradient-to-t from-[#F8F9FA] to-transparent" />
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* ─── Categories ──────────────────────────────────────────── */}
        <AnimatedSection className="py-8" delay={100}>
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-2xl font-display font-bold text-dark-900">Browse Categories</h2>
          </div>
          <div
            ref={categoryScrollRef}
            className="flex gap-3 overflow-x-auto scrollbar-hide pb-2 -mx-1 px-1"
          >
            <button
              onClick={() => setActiveCategory(null)}
              className={`flex-shrink-0 flex flex-col items-center gap-2 px-5 py-3 rounded-2xl border-2 transition-all duration-200 min-w-[100px]
                ${!activeCategory
                  ? 'border-primary bg-primary-50 text-primary shadow-premium'
                  : 'border-dark-200 bg-white text-dark-600 hover:border-primary-300 hover:bg-primary-50'
                }`}
            >
              <span className="text-2xl">🍾</span>
              <span className="text-sm font-medium whitespace-nowrap">All</span>
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id === activeCategory ? null : cat.id)}
                aria-pressed={activeCategory === cat.id}
                className={`flex-shrink-0 flex flex-col items-center gap-2 px-5 py-3 rounded-2xl border-2 transition-all duration-200 min-w-[100px]
                  ${activeCategory === cat.id
                    ? 'border-primary bg-primary-50 text-primary shadow-premium'
                    : 'border-dark-200 bg-white text-dark-600 hover:border-primary-300 hover:bg-primary-50'
                  }`}
              >
                <span className="text-2xl" aria-hidden="true">{{ whisky: '🥃', beer: '🍺', rum: '🥃', vodka: '🍸', gin: '🍸', wine: '🍷', brandy: '🥃' }[cat.id] || cat.icon || '🍷'}</span>
                <span className="text-sm font-medium whitespace-nowrap">{cat.name}</span>
              </button>
            ))}
            {categoriesLoading && <p className="py-3 text-sm text-dark-500" role="status">Loading categories…</p>}
            {categoriesError && <p className="py-3 text-sm text-red-600" role="alert">Categories could not be loaded.</p>}
          </div>
        </AnimatedSection>

        {/* ─── AI Picks ───────────────────────────────────── */}
        {aiPicks.length > 0 && (
          <AnimatedSection className="mb-4 pt-2" delay={150}>
            <div className="bg-gradient-to-r from-primary-900 via-primary-800 to-primary-700 rounded-3xl p-6 sm:p-8 shadow-premium">
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h2 className="text-2xl sm:text-3xl font-display font-bold text-white flex items-center gap-2">
                    <Sparkles className="w-6 h-6 text-accent" /> AI Picks For You
                  </h2>
                  <p className="text-primary-200 text-sm mt-1">Curated by occasion, value and ratings from the live catalog.</p>
                </div>
                <Link to="/ai-sommelier" className="hidden sm:inline-flex items-center gap-1 text-accent font-medium hover:underline flex-shrink-0">
                  Ask Sip <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 sm:gap-5">
                {aiPicks.map((product) => (
                  <div key={product.id} className="bg-white rounded-2xl p-3">
                    <ProductCard product={product} />
                    {product.aiReasons?.length > 0 && (
                      <p className="px-1 pb-1 text-[11px] text-primary-700 font-medium">{product.aiReasons.join(' · ')}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </AnimatedSection>
        )}

        {/* ─── Trending Now ───────────────────────────────────── */}
        <AnimatedSection className="mb-16 pt-8" delay={200}>
          <div className="flex items-center justify-between mb-8">
            <h2 className="text-2xl sm:text-3xl font-display font-bold text-dark-900">Explore the catalog</h2>
            <Link to="/search" className="text-primary font-medium hover:text-primary-600 flex items-center gap-1 group">
              View all bottles
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </Link>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
            {displayTrending.length > 0 ? displayTrending.map((product) => (
              <ProductCard key={product.id} product={product} />
            )) : productsLoading ? (
              <p className="col-span-full text-dark-500" role="status">Loading the catalog…</p>
            ) : productsError ? (
              <div className="col-span-full rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700" role="alert">
                <p>{productsError}</p>
                <button type="button" onClick={fetchProducts} className="mt-2 font-semibold underline">Try again</button>
              </div>
            ) : (
              <p className="col-span-full text-dark-500">No products are available yet.</p>
            )}
          </div>
        </AnimatedSection>

        {/* ─── Nearby Licensed Stores ──────────────────────────────── */}
        <AnimatedSection className="py-6" delay={200}>
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-2xl font-display font-bold text-dark-900">Nearby Licensed Stores</h2>
            {realStores.length > 0 && <span className="text-sm text-dark-500">{realStores.length} nearby</span>}
          </div>
          <div className="flex gap-4 overflow-x-auto scrollbar-hide pb-2 -mx-1 px-1">
            {realStores.length > 0 ? realStores.map((store) => (
              <article key={store.id} className="bg-white rounded-2xl p-6 shadow-sm border border-dark-200 hover:shadow-md transition-shadow flex-shrink-0 w-[300px] sm:w-[340px]">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-bold text-dark-900">{store.name}</h3>
                  <span className="text-xs font-semibold bg-primary-50 text-primary-700 px-2 py-1 rounded-md">{store.licenseType || 'Licensed store'}</span>
                </div>
                <p className="text-dark-500 text-sm mb-4 line-clamp-2">{store.locationName || store.licenseType}</p>
                <div className="flex items-center gap-4 text-sm text-dark-600 font-medium">
                  <span className="flex items-center gap-1">
                    <MapPin className="w-4 h-4 text-dark-400" />
                    {Number.isFinite(store.distanceKm) ? `${store.distanceKm.toFixed(1)} km` : 'Distance unavailable'}
                  </span>
                  <span className={`flex items-center gap-1 ${store.isDeliverable ? 'text-green-700' : 'text-dark-500'}`}>
                    <span className={`w-2 h-2 rounded-full ${store.isDeliverable ? 'bg-green-500' : 'bg-dark-300'}`} />
                    {store.isDeliverable ? `${store.estimatedDeliveryMins || '—'} min delivery` : 'Outside delivery area'}
                  </span>
                </div>
              </article>
            )) : storesLoading ? (
              <p className="text-dark-500" role="status">Finding nearby stores…</p>
            ) : storesError ? (
              <p className="text-dark-500" role="status">Nearby stores are temporarily unavailable.</p>
            ) : (
              <p className="text-dark-500">No nearby stores are available for this location.</p>
            )}
          </div>
        </AnimatedSection>


        {/* ─── All Products ───────────────────────────────────────── */}
        <AnimatedSection className="py-6 pb-12" delay={400}>
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="text-2xl font-display font-bold text-dark-900">
                {activeCategory
                  ? `${categories.find(c => c.id === activeCategory)?.name || 'Products'}`
                  : 'All Products'}
              </h2>
              <p className="text-dark-400 text-sm mt-1">
                {productsLoading ? 'Loading catalog…' : `${filteredProducts.length} ${filteredProducts.length === 1 ? 'product' : 'products'} available`}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5">
            {filteredProducts.map((product, i) => (
              <div key={product.id} className="animate-fade-in-up" style={{ animationDelay: `${i * 60}ms` }}>
                <ProductCard product={product} />
              </div>
            ))}
          </div>
          {filteredProducts.length === 0 && !productsLoading && (
            <div className="text-center py-16">
              <p className="text-5xl mb-4">🔍</p>
              <h3 className="text-xl font-display font-bold text-dark-700 mb-2">{productsError ? 'Catalog unavailable' : 'No products found'}</h3>
              <p className="text-dark-400">{productsError || 'Try selecting a different category or check back soon.'}</p>
              {productsError && <button type="button" onClick={fetchProducts} className="mt-4 text-primary font-semibold underline">Try again</button>}
            </div>
          )}
        </AnimatedSection>
      </div>
    </div>
  );
}
