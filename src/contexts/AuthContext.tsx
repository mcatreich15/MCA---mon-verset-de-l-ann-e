import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { BOOTSTRAP_SUPER_ADMIN_EMAIL } from '../constants/mca';
import { hashEmailGlobal, normalizeEmail } from '../lib/crypto';
import { auth, db, googleProvider } from '../lib/firebase';
import { ensureInitialPlatformSetup } from '../services/firestoreService';
import { AdminInvite, AdminUser } from '../types';

interface AuthContextValue {
  user: User | null;
  adminProfile: AdminUser | null;
  loading: boolean;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  getIdToken: (forceRefresh?: boolean) => Promise<string>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [adminProfile, setAdminProfile] = useState<AdminUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const resolveAdminAccess = useCallback(async (firebaseUser: User | null) => {
    if (!firebaseUser || !firebaseUser.email || !firebaseUser.emailVerified) {
      setAdminProfile(null);
      setLoading(false);
      return;
    }

    try {
      const adminRef = doc(db, 'admins', firebaseUser.uid);
      const adminSnap = await getDoc(adminRef);

      if (adminSnap.exists()) {
        const data = adminSnap.data() as AdminUser;
        if (data.active) {
          setAdminProfile(data);
          setAuthError(null);
        } else {
          setAdminProfile(null);
          setAuthError("Votre compte administrateur a été désactivé par un SUPER_ADMIN.");
        }
        setLoading(false);
        return;
      }

      const emailNorm = normalizeEmail(firebaseUser.email);

      // 1. Secure bootstrap for the verified initial SUPER_ADMIN (zero hardcoded password)
      if (emailNorm === BOOTSTRAP_SUPER_ADMIN_EMAIL) {
        const displayName = (firebaseUser.displayName || 'Super Administrateur MCA').slice(0, 120);
        await setDoc(adminRef, {
          uid: firebaseUser.uid,
          email: emailNorm,
          displayName,
          role: 'SUPER_ADMIN',
          active: true,
          createdBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await ensureInitialPlatformSetup(firebaseUser.uid);
        const createdSnap = await getDoc(adminRef);
        setAdminProfile(createdSnap.data() as AdminUser);
        setAuthError(null);
        setLoading(false);
        return;
      }

      // 2. Check pre-authorized admin invitation created by a SUPER_ADMIN
      const emailHash = await hashEmailGlobal(emailNorm);
      const inviteRef = doc(db, 'adminInvites', emailHash);
      try {
        const inviteSnap = await getDoc(inviteRef);
        if (inviteSnap.exists()) {
          const invite = inviteSnap.data() as AdminInvite;
          const batch = writeBatch(db);
          batch.set(adminRef, {
            uid: firebaseUser.uid,
            email: emailNorm,
            displayName: (firebaseUser.displayName || invite.displayName || 'Administrateur MCA').slice(0, 120),
            role: invite.role,
            active: true,
            createdBy: invite.invitedBy,
            inviteHash: emailHash,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          batch.delete(inviteRef);
          await batch.commit();

          const claimedSnap = await getDoc(adminRef);
          setAdminProfile(claimedSnap.data() as AdminUser);
          setAuthError(null);
          setLoading(false);
          return;
        }
      } catch {
        // No invite exists or permission denied -> user is not an authorized admin
      }

      setAdminProfile(null);
      setAuthError(
        `Le compte ${firebaseUser.email} n'est pas autorisé à accéder à l'administration MCA. Demandez à un SUPER_ADMIN de vous inviter.`
      );
    } catch (err) {
      console.error('Erreur lors de la vérification des droits administrateur:', err);
      setAdminProfile(null);
      setAuthError(
        err instanceof Error
          ? err.message
          : "Impossible de vérifier vos droits d'administration."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setLoading(true);
      void resolveAdminAccess(firebaseUser);
    });
    return () => unsub();
  }, [resolveAdminAccess]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Échec de la connexion Google.';
      setAuthError(message);
    }
  }, []);

  const signOut = useCallback(async () => {
    await firebaseSignOut(auth);
    setAdminProfile(null);
    setAuthError(null);
  }, []);

  const getIdToken = useCallback(async (forceRefresh = false) => {
    if (!auth.currentUser) {
      throw new Error('Utilisateur non authentifié.');
    }
    return auth.currentUser.getIdToken(forceRefresh);
  }, []);

  const isAdmin = Boolean(adminProfile?.active);
  const isSuperAdmin = Boolean(adminProfile?.active && adminProfile.role === 'SUPER_ADMIN');

  return (
    <AuthContext.Provider
      value={{
        user,
        adminProfile,
        loading,
        isAdmin,
        isSuperAdmin,
        authError,
        signInWithGoogle,
        signOut,
        getIdToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth doit être utilisé dans un AuthProvider.');
  }
  return ctx;
}
