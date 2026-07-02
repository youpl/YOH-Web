import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { apiPost, type Me } from '../api/client';
import RoleBadge from './RoleBadge';

const navClass = ({ isActive }: { isActive: boolean }) =>
  `px-3 py-2 rounded-md text-sm font-medium transition-colors ${
    isActive ? 'bg-mc-green/15 text-mc-green' : 'text-gray-300 hover:text-white hover:bg-white/5'
  }`;

export default function Layout({ me }: { me: Me | null }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const isStaff = me !== null && (me.role === 'moderator' || me.role === 'admin');

  async function logout() {
    await apiPost('/api/auth/logout');
    await queryClient.invalidateQueries({ queryKey: ['me'] });
    navigate('/');
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-mc-border bg-mc-panel">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
          <Link to="/" className="flex items-center gap-2 text-lg font-bold text-white">
            <span className="inline-block h-6 w-6 rounded bg-mc-green" />
            YOH<span className="text-mc-green">Client</span>
          </Link>
          <nav className="flex flex-1 items-center gap-1">
            <NavLink to="/patch-notes" className={navClass}>Mises à jour</NavLink>
            {me && <NavLink to="/library" className={navClass}>Librairie</NavLink>}
            {me && <NavLink to="/upload" className={navClass}>Upload</NavLink>}
            {isStaff && <NavLink to="/admin/moderation" className={navClass}>Modération</NavLink>}
            {isStaff && <NavLink to="/admin/users" className={navClass}>Utilisateurs</NavLink>}
            {me?.role === 'admin' && <NavLink to="/admin/audit" className={navClass}>Audit</NavLink>}
          </nav>
          {me ? (
            <div className="flex items-center gap-3">
              <Link to="/account" className="flex items-center gap-3 hover:opacity-80">
                {me.discord_avatar && (
                  <img src={me.discord_avatar} alt="" className="h-8 w-8 rounded-full" />
                )}
                <div className="text-right">
                  <div className="text-sm font-medium text-white">{me.display_name}</div>
                  <RoleBadge role={me.role} />
                </div>
              </Link>
              <button
                onClick={logout}
                className="rounded-md border border-mc-border px-3 py-1.5 text-sm text-gray-300 hover:bg-white/5"
              >
                Déconnexion
              </button>
            </div>
          ) : (
            <Link
              to="/login"
              className="rounded-md bg-mc-green px-4 py-2 text-sm font-semibold text-black hover:brightness-110"
            >
              Connexion
            </Link>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">
        <Outlet />
      </main>
      <footer className="border-t border-mc-border py-6 text-center text-xs text-gray-500">
        YOH Client — portail communautaire · builders, modérateurs, développeurs
      </footer>
    </div>
  );
}
