import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { OFFICIAL_MCA_LOGO_URL } from '../constants/mca';

interface PublicHeaderProps {
  logoUrl?: string;
  activeYear?: string;
}

export function PublicHeader({ logoUrl = OFFICIAL_MCA_LOGO_URL, activeYear = '2026' }: PublicHeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  const isActive = (path: string) =>
    location.pathname === path
      ? 'text-[#0B1B3B] font-semibold border-b-2 border-[#B88A1E] pb-0.5'
      : 'text-slate-600 hover:text-[#0B1B3B] transition-colors';

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-stone-200">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line institutional brand */}
        <Link
          to="/"
          className="flex items-center gap-3 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B88A1E] rounded-md"
        >
          <img
            src={logoUrl}
            alt="Logo officiel de la Mission de Christ en Action (MCA)"
            referrerPolicy="no-referrer"
            className="h-11 w-auto object-contain shrink-0"
          />
          <span className="font-editorial text-lg font-bold tracking-tight text-[#0B1B3B] whitespace-nowrap shrink-0">
            MCA – Mon Verset
          </span>
        </Link>

        {/* Zone 2: Clean single-line text navigation links */}
        <nav className="hidden md:flex items-center gap-7 text-sm">
          <Link to="/" className={`whitespace-nowrap shrink-0 ${isActive('/')}`}>
            Accueil
          </Link>
          <Link
            to={`/verset/${activeYear}`}
            className={`whitespace-nowrap shrink-0 ${isActive(`/verset/${activeYear}`)}`}
          >
            Édition {activeYear}
          </Link>
          <Link
            to="/confidentialite"
            className={`whitespace-nowrap shrink-0 ${isActive('/confidentialite')}`}
          >
            Confidentialité
          </Link>
          <Link
            to="/admin"
            className={`whitespace-nowrap shrink-0 ${isActive('/admin')}`}
          >
            Administration
          </Link>
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="hidden md:flex items-center shrink-0">
          <Link
            to={`/verset/${activeYear}`}
            className="px-4 py-2 text-xs font-semibold tracking-wide text-white bg-[#0B1B3B] hover:bg-[#162B54] rounded-lg transition-colors whitespace-nowrap shrink-0 border border-[#B88A1E]/40"
          >
            Recevoir mon verset
          </Link>
        </div>

        {/* Mobile menu button */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label={mobileOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
          className="md:hidden p-2.5 rounded-lg text-slate-700 hover:bg-stone-100 cursor-pointer"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="md:hidden bg-white border-t border-stone-200 px-4 py-4 space-y-2">
          <Link
            to="/"
            onClick={() => setMobileOpen(false)}
            className="block py-2.5 px-3 rounded-lg text-sm font-medium text-slate-800 hover:bg-stone-50"
          >
            Accueil
          </Link>
          <Link
            to={`/verset/${activeYear}`}
            onClick={() => setMobileOpen(false)}
            className="block py-2.5 px-3 rounded-lg text-sm font-medium text-slate-800 hover:bg-stone-50"
          >
            Édition {activeYear}
          </Link>
          <Link
            to="/confidentialite"
            onClick={() => setMobileOpen(false)}
            className="block py-2.5 px-3 rounded-lg text-sm font-medium text-slate-800 hover:bg-stone-50"
          >
            Politique de confidentialité
          </Link>
          <Link
            to="/admin"
            onClick={() => setMobileOpen(false)}
            className="block py-2.5 px-3 rounded-lg text-sm font-medium text-slate-800 hover:bg-stone-50"
          >
            Espace Administrateur
          </Link>
          <div className="pt-2 border-t border-stone-100">
            <Link
              to={`/verset/${activeYear}`}
              onClick={() => setMobileOpen(false)}
              className="block w-full text-center py-2.5 px-4 rounded-lg text-sm font-semibold text-white bg-[#0B1B3B]"
            >
              Recevoir mon verset
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
