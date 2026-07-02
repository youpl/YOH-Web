import { Routes, Route, Navigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { apiGet, type Me, type Role } from './api/client';
import Layout from './components/Layout';
import Home from './pages/Home';
import PatchNotes from './pages/PatchNotes';
import Library from './pages/Library';
import AssetDetail from './pages/AssetDetail';
import Upload from './pages/Upload';
import Login from './pages/Login';
import Account from './pages/Account';
import Users from './pages/admin/Users';
import ModerationQueue from './pages/admin/ModerationQueue';
import AuditLog from './pages/admin/AuditLog';

const STAFF_ROLES: Role[] = ['moderator', 'admin'];

export function useMe() {
  return useQuery({
    queryKey: ['me'],
    queryFn: () => apiGet<{ user: Me | null }>('/api/me'),
  });
}

export default function App() {
  const { data, isLoading } = useMe();
  const me = data?.user ?? null;
  const isStaff = me !== null && STAFF_ROLES.includes(me.role);
  const isAdmin = me?.role === 'admin';

  if (isLoading) {
    return <div className="flex h-screen items-center justify-center text-gray-400">Chargement…</div>;
  }

  return (
    <Routes>
      <Route element={<Layout me={me} />}>
        <Route path="/" element={<Home />} />
        <Route path="/patch-notes" element={<PatchNotes />} />
        <Route path="/login" element={me ? <Navigate to="/" replace /> : <Login />} />
        <Route path="/account" element={me ? <Account me={me} /> : <Navigate to="/login" replace />} />
        <Route path="/library" element={me ? <Library /> : <Navigate to="/login" replace />} />
        <Route path="/library/:id" element={me ? <AssetDetail me={me} /> : <Navigate to="/login" replace />} />
        <Route path="/upload" element={me ? <Upload /> : <Navigate to="/login" replace />} />
        <Route path="/admin/moderation" element={isStaff ? <ModerationQueue /> : <Navigate to="/" replace />} />
        <Route path="/admin/users" element={isStaff ? <Users isAdmin={isAdmin} /> : <Navigate to="/" replace />} />
        <Route path="/admin/audit" element={isAdmin ? <AuditLog /> : <Navigate to="/" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
