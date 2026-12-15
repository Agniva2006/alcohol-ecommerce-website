import { Link } from 'react-router-dom';
import { Heart, ShoppingCart } from 'lucide-react';
import useCartStore from '../../store/cartStore';
import useWishlistStore from '../../store/wishlistStore';
import useToastStore from '../../store/toastStore';
import { formatCurrency, getDiscountPercent, cn } from '../../utils/helpers';
import StarRating from '../common/StarRating';

function ProductCard({ product }) {
  const addItem = useCartStore((s) => s.addItem);
  const cartQuantity = useCartStore((s) => s.items.find((item) => item.id === product.id)?.quantity || 0);
  const toggleItem = useWishlistStore((s) => s.toggleItem);
  const wishlisted = useWishlistStore((s) => s.isInWishlist(product.id));
  const toast = useToastStore();
  const discount = product.originalPrice
    ? getDiscountPercent(product.originalPrice, product.price)
    : product.discount || 0;
  const remainingStock = product.inStock ? Math.max(0, Number(product.stock ?? 1) - cartQuantity) : 0;
  const productPath = `/product/${encodeURIComponent(product.id)}`;

  const handleAddToCart = () => {
    if (remainingStock < 1) {
      toast.info('You have added all available stock to your cart.');
      return;
    }
    addItem(product);
    toast.success('Added to cart.');
  };

  const handleToggleWishlist = () => {
    const added = toggleItem(product);
    toast[added ? 'success' : 'info'](added ? 'Added to wishlist.' : 'Removed from wishlist.');
  };

  const handleImageError = (event) => {
    if (event.currentTarget.dataset.fallbackApplied) return;
    event.currentTarget.dataset.fallbackApplied = 'true';
    event.currentTarget.src = '/images/placeholder.svg';
  };

  return (
    <article className="group h-full overflow-hidden rounded-xl bg-white shadow-card transition-shadow duration-300 hover:shadow-card-hover">
      <div className="relative aspect-square overflow-hidden bg-dark-100">
        <Link to={productPath} aria-label={`View ${product.name}`} className="block h-full w-full">
          <img src={product.image || '/images/placeholder.svg'} alt={product.name} onError={handleImageError} className="h-full w-full object-contain p-4 transition-transform duration-500 group-hover:scale-105" loading="lazy" />
        </Link>

        {discount > 0 && product.inStock && <span className="absolute left-3 top-3 rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-bold text-white shadow-md">{discount}% off</span>}

        <button type="button" onClick={handleToggleWishlist} className={cn('absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full shadow-md transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary', wishlisted ? 'bg-red-50 text-red-600 hover:bg-red-100' : 'bg-white/95 text-dark-500 hover:text-red-600')} aria-label={wishlisted ? `Remove ${product.name} from wishlist` : `Add ${product.name} to wishlist`} aria-pressed={wishlisted}>
          <Heart size={18} strokeWidth={2} fill={wishlisted ? 'currentColor' : 'none'} />
        </button>

        {!product.inStock && <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-white/75 backdrop-blur-[2px]"><span className="rounded-full bg-dark-900/85 px-4 py-2 text-sm font-semibold text-white">Out of stock</span></div>}
      </div>

      <div className="flex h-[190px] flex-col p-4">
        <div className="min-h-0 flex-1">
          <Link to={productPath} className="block focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
            <h2 className="line-clamp-2 text-sm font-semibold text-dark-900 transition-colors group-hover:text-primary">{product.name}</h2>
          </Link>
          <p className="mt-1 text-xs text-dark-500">{product.brand}{product.volume && <span className="text-dark-400"> · {product.volume}</span>}</p>
          {product.rating != null ? <div className="mt-2 flex items-center gap-1.5"><StarRating rating={product.rating} size="sm" /><span className="text-[11px] font-medium text-dark-500">({product.reviewCount || 0})</span></div> : <p className="mt-2 text-[11px] text-dark-400">No reviews yet</p>}
        </div>

        <div className="mt-3 flex items-end justify-between border-t border-dark-100 pt-3">
          <div className="flex flex-col">
            <span className="text-lg font-bold leading-tight text-primary">{formatCurrency(product.price)}</span>
            {product.originalPrice > product.price && <span className="mt-0.5 text-xs text-dark-400 line-through">{formatCurrency(product.originalPrice)}</span>}
          </div>
          <button type="button" onClick={handleAddToCart} disabled={remainingStock < 1} className={cn('flex h-10 w-10 items-center justify-center rounded-lg transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary', remainingStock > 0 ? 'bg-primary text-white hover:bg-primary-800 active:scale-95' : 'cursor-not-allowed bg-dark-200 text-dark-400')} aria-label={remainingStock > 0 ? `Add ${product.name} to cart` : `${product.name} has no more stock available`}>
            <ShoppingCart size={18} strokeWidth={2} />
          </button>
        </div>
      </div>
    </article>
  );
}

export default ProductCard;
