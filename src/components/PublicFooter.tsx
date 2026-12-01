import { Link } from 'react-router-dom';
import { MCA_MOTTO, MCA_ORGANIZATION_NAME, OFFICIAL_MCA_LOGO_URL } from '../constants/mca';

interface PublicFooterProps {
  logoUrl?: string;
  motto?: string;
}

export function PublicFooter({
  logoUrl = OFFICIAL_MCA_LOGO_URL,
  motto = MCA_MOTTO,
}: PublicFooterProps) {
  return (
    <footer className="bg-[#0B1B3B] text-white border-t-2 border-[#B88A1E]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-8 pb-8 border-b border-white/15">
          <div className="flex items-center gap-4">
            <div className="bg-white rounded-lg p-1.5 shrink-0">
              <img
                src={logoUrl}
                alt="Logo officiel MCA"
                referrerPolicy="no-referrer"
                className="h-14 w-auto object-contain"
              />
            </div>
            <div>
              <p className="font-editorial text-lg font-semibold text-white">
                {MCA_ORGANIZATION_NAME}
              </p>
              <p className="text-xs tracking-wider text-[#E6C767] font-medium mt-1">
                « {motto} »
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-sm text-slate-300">
            <Link to="/" className="hover:text-[#E6C767] transition-colors">
              Accueil
            </Link>
            <Link to="/verset/2026" className="hover:text-[#E6C767] transition-colors">
              Édition 2026
            </Link>
            <Link to="/confidentialite" className="hover:text-[#E6C767] transition-colors">
              Confidentialité &amp; Suppression
            </Link>
            <Link to="/admin" className="hover:text-[#E6C767] transition-colors">
              Administration
            </Link>
          </div>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-400">
          <p>© {new Date().getFullYear()} Mission de Christ en Action (MCA). Tous droits réservés.</p>
          <p>Plateforme officielle — Mon Verset de l&apos;Année</p>
        </div>
      </div>
    </footer>
  );
}
