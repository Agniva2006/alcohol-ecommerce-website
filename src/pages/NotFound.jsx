import { Link } from 'react-router-dom';
import { Compass, Home } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="min-h-[70vh] flex items-center justify-center px-4 py-16">
      <div className="max-w-lg w-full text-center animate-fade-in">
        <p className="text-8xl font-display font-black text-primary-100 select-none">404</p>
        <h1 className="text-3xl font-display font-bold text-dark-900 mt-2 mb-3">This page is off the shelf</h1>
        <p className="text-dark-500 mb-8">
          The page you are looking for may have been moved, sold out, or never existed.
          Let&apos;s get you back to the good stuff.
        </p>
        <div className="flex flex-wrap gap-3 justify-center">
          <Link
            to="/"
            className="inline-flex items-center gap-2 bg-primary text-white px-6 py-3 rounded-xl font-medium hover:bg-primary-800 transition shadow-premium"
          >
            <Home className="w-4 h-4" /> Back to Home
          </Link>
          <Link
            to="/search"
            className="inline-flex items-center gap-2 bg-white text-dark-800 border border-dark-200 px-6 py-3 rounded-xl font-medium hover:border-primary hover:text-primary transition"
          >
            <Compass className="w-4 h-4" /> Browse the catalog
          </Link>
        </div>
      </div>
    </div>
  );
}
