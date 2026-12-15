import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search as SearchIcon, X, Clock, SlidersHorizontal } from 'lucide-react';
import useProductStore from '../store/productStore';
import api from '../api';
import ProductCard from '../components/product/ProductCard';
import LoadingSpinner from '../components/common/LoadingSpinner';

const priceRanges = [
  { label: 'Under ₹500', min: 0, max: 500 },
  { label: '₹500–₹1,000', min: 500, max: 1000 },
  { label: '₹1,000–₹2,500', min: 1000, max: 2500 },
  { label: '₹2,500–₹5,000', min: 2500, max: 5000 },
  { label: '₹5,000+', min: 5000, max: Infinity },
];

const sortOptions = [
  { id: 'relevance', label: 'Relevance' },
  { id: 'price-asc', label: 'Price: Low to High' },
  { id: 'price-desc', label: 'Price: High to Low' },
  { id: 'rating', label: 'Highest Rated' },
];

const categoryIcons = { whisky: '🥃', beer: '🍺', rum: '🥃', vodka: '🍸', gin: '🍸', wine: '🍷', brandy: '🥃' };

export default function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState(() => searchParams.get('q') || '');
  const [selectedCategory, setSelectedCategory] = useState(() => (searchParams.get('category') || '').toLowerCase());
  const [selectedPrice, setSelectedPrice] = useState(null);
  const [sortBy, setSortBy] = useState('relevance');
  const [showFilters, setShowFilters] = useState(false);
  const [categories, setCategories] = useState([]);
  const [categoriesError, setCategoriesError] = useState(false);
  const [recentSearches, setRecentSearches] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('sipandsavor-recent-searches') || '[]');
      return Array.isArray(saved) ? saved.filter((term) => typeof term === 'string').slice(0, 6) : [];
    } catch {
      return [];
    }
  });

  const products = useProductStore((s) => s.products);
  const isLoading = useProductStore((s) => s.isLoading);
  const error = useProductStore((s) => s.error);
  const fetchProducts = useProductStore((s) => s.fetchProducts);

  useEffect(() => {
    let active = true;
    api.get('/categories')
      .then((res) => { if (active) setCategories(Array.isArray(res.data) ? res.data : []); })
      .catch(() => { if (active) setCategoriesError(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    setQuery(searchParams.get('q') || '');
    setSelectedCategory((searchParams.get('category') || '').toLowerCase());
  }, [searchParams]);

  const filteredResults = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    let matches = products.filter((product) => {
      if (!normalizedQuery) return true;
      return [product.name, product.brand, product.category, product.subCategory]
        .filter(Boolean)
        .some((value) => String(value).toLocaleLowerCase().includes(normalizedQuery));
    });

    if (selectedCategory) matches = matches.filter((product) => String(product.category || '').toLowerCase() === selectedCategory);
    if (selectedPrice !== null) {
      const range = priceRanges[selectedPrice];
      matches = matches.filter((product) => product.price >= range.min && product.price < range.max);
    }
    if (sortBy === 'price-asc') matches.sort((a, b) => a.price - b.price);
    if (sortBy === 'price-desc') matches.sort((a, b) => b.price - a.price);
    if (sortBy === 'rating') matches.sort((a, b) => (b.rating || 0) - (a.rating || 0));
    return matches;
  }, [products, query, selectedCategory, selectedPrice, sortBy]);

  const updateUrl = (nextQuery, nextCategory) => {
    const params = new URLSearchParams();
    if (nextQuery.trim()) params.set('q', nextQuery.trim());
    if (nextCategory) params.set('category', nextCategory);
    setSearchParams(params);
  };

  const rememberSearch = (term) => {
    const cleanTerm = term.trim();
    if (!cleanTerm) return;
    const next = [cleanTerm, ...recentSearches.filter((item) => item.toLowerCase() !== cleanTerm.toLowerCase())].slice(0, 6);
    setRecentSearches(next);
    try { localStorage.setItem('sipandsavor-recent-searches', JSON.stringify(next)); } catch { /* Storage may be unavailable. */ }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    rememberSearch(query);
    updateUrl(query, selectedCategory);
  };

  const handleCategoryChange = (category) => {
    const next = selectedCategory === category ? '' : category;
    setSelectedCategory(next);
    updateUrl(query, next);
  };

  const clearSearch = () => {
    setQuery('');
    updateUrl('', selectedCategory);
  };

  const clearFilters = () => {
    setSelectedPrice(null);
    setSelectedCategory('');
    updateUrl(query, '');
  };

  const showRecentSearches = !query.trim() && !selectedCategory && selectedPrice === null && recentSearches.length > 0;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
      <header className="mb-6">
        <h1 className="text-2xl sm:text-3xl font-display font-bold text-dark-900">Shop the collection</h1>
        <p className="mt-1 text-sm text-dark-500">Search bottles or narrow the catalog by category and price.</p>
      </header>

      <form onSubmit={handleSubmit} className="relative mb-6">
        <SearchIcon className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-dark-400" aria-hidden="true" />
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by bottle, brand, or category" aria-label="Search products" className="w-full pl-12 pr-24 py-4 bg-white border border-dark-200 rounded-2xl text-base sm:text-lg focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary shadow-card transition-all" />
        {query && <button type="button" onClick={clearSearch} className="absolute right-16 top-1/2 -translate-y-1/2 p-2 text-dark-400 hover:text-dark-700" aria-label="Clear search"><X className="w-5 h-5" /></button>}
        <button type="submit" className="absolute right-2 top-1/2 -translate-y-1/2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-800">Search</button>
      </form>

      <div className="flex items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setShowFilters((visible) => !visible)} aria-expanded={showFilters} className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${showFilters ? 'bg-primary text-white' : 'bg-dark-100 text-dark-700 hover:bg-dark-200'}`}><SlidersHorizontal className="w-4 h-4" /> Filters</button>
          {(selectedCategory || selectedPrice !== null) && <button type="button" onClick={clearFilters} className="text-sm text-red-600 hover:underline">Clear filters</button>}
        </div>
        <label className="text-xs sm:text-sm text-dark-600">
          <span className="sr-only">Sort products</span>
          <select value={sortBy} onChange={(event) => setSortBy(event.target.value)} className="max-w-[180px] px-3 py-2 border border-dark-200 rounded-lg text-sm bg-white focus:outline-none focus:border-primary">
            {sortOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select>
        </label>
      </div>

      {showFilters && (
        <section className="bg-white rounded-xl p-5 shadow-card border border-dark-200/50 mb-6" aria-label="Product filters">
          <h2 className="text-sm font-semibold text-dark-700 mb-3">Category</h2>
          <div className="flex flex-wrap gap-2 mb-5">
            <button type="button" onClick={() => handleCategoryChange('')} aria-pressed={!selectedCategory} className={`px-4 py-1.5 rounded-full text-sm font-medium ${!selectedCategory ? 'bg-primary text-white' : 'bg-dark-100 text-dark-600 hover:bg-dark-200'}`}>All</button>
            {categories.map((category) => <button key={category.id} type="button" onClick={() => handleCategoryChange(category.id)} aria-pressed={selectedCategory === category.id} className={`px-4 py-1.5 rounded-full text-sm font-medium ${selectedCategory === category.id ? 'bg-primary text-white' : 'bg-dark-100 text-dark-600 hover:bg-dark-200'}`}><span aria-hidden="true">{categoryIcons[category.id] || category.icon || '🍷'} </span>{category.name}</button>)}
            {categoriesError && <p className="text-sm text-red-600" role="status">Categories could not be loaded.</p>}
          </div>
          <h2 className="text-sm font-semibold text-dark-700 mb-3">Price range</h2>
          <div className="flex flex-wrap gap-2">
            {priceRanges.map((range, index) => <button key={range.label} type="button" onClick={() => setSelectedPrice(selectedPrice === index ? null : index)} aria-pressed={selectedPrice === index} className={`px-4 py-1.5 rounded-full text-sm font-medium ${selectedPrice === index ? 'bg-primary text-white' : 'bg-dark-100 text-dark-600 hover:bg-dark-200'}`}>{range.label}</button>)}
          </div>
        </section>
      )}

      {showRecentSearches && (
        <section className="mb-8" aria-label="Recent searches">
          <h2 className="text-sm font-semibold text-dark-500 uppercase tracking-wider mb-3">Recent searches</h2>
          <div className="flex flex-wrap gap-2">
            {recentSearches.map((term) => <button key={term} type="button" onClick={() => { setQuery(term); updateUrl(term, selectedCategory); }} className="inline-flex items-center gap-2 py-2 px-3 rounded-full bg-white border border-dark-200 hover:border-primary text-sm text-dark-700"><Clock className="w-4 h-4 text-dark-400" />{term}</button>)}
          </div>
        </section>
      )}

      <p className="text-sm text-dark-500 mb-4" aria-live="polite">{isLoading ? 'Loading catalog…' : `${filteredResults.length} ${filteredResults.length === 1 ? 'product' : 'products'} found`}{query.trim() && <span className="font-medium"> for “{query.trim()}”</span>}</p>

      {isLoading && products.length === 0 ? (
        <div className="py-12"><LoadingSpinner size="lg" text="Loading the catalog…" /></div>
      ) : error && products.length === 0 ? (
        <div className="text-center py-16 rounded-2xl bg-white border border-dark-100"><h2 className="text-lg font-semibold text-dark-800 mb-2">The catalog couldn’t load</h2><p className="text-dark-500 text-sm mb-4">{error}</p><button type="button" onClick={fetchProducts} className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-800">Try again</button></div>
      ) : filteredResults.length > 0 ? (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 md:gap-6">{filteredResults.map((product) => <ProductCard key={product.id} product={product} />)}</div>
      ) : (
        <div className="text-center py-16 rounded-2xl bg-white border border-dark-100"><SearchIcon className="w-12 h-12 text-dark-300 mx-auto mb-4" aria-hidden="true" /><h2 className="text-lg font-semibold text-dark-700 mb-1">No matching products</h2><p className="text-dark-500 text-sm">Try another search or clear one of the filters.</p>{(selectedCategory || selectedPrice !== null) && <button type="button" onClick={clearFilters} className="mt-4 text-primary font-semibold hover:underline">Clear filters</button>}</div>
      )}
    </div>
  );
}
