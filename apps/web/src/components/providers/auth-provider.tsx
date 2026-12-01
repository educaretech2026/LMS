"use client";

import { createContext, useContext, useEffect, useState, useCallback } from "react";
import { checkModulePermission } from "@/lib/permissions";

interface AuthContextType {
  role: string | null;
  name: string | null;
  email: string | null;
  centreName: string | null;
  userId: string | null;
  permissions: string[];
  mustChangePassword: boolean;
  setMustChangePassword: (val: boolean) => void;
  hasPermission: (moduleKey: string) => boolean;
}

const AuthContext = createContext<AuthContextType>({
  role: null,
  name: null,
  email: null,
  centreName: null,
  userId: null,
  permissions: [],
  mustChangePassword: false,
  setMustChangePassword: () => {},
  hasPermission: () => false,
});

export function AuthProvider({
  children,
  initialRole = null,
  initialName = null,
  initialEmail = null,
  initialCentreName = null,
  initialUserId = null,
  initialPermissions = [],
  initialMustChangePassword = false,
}: {
  children: React.ReactNode;
  initialRole?: string | null;
  initialName?: string | null;
  initialEmail?: string | null;
  initialCentreName?: string | null;
  initialUserId?: string | null;
  initialPermissions?: string[];
  initialMustChangePassword?: boolean;
}) {
  const [role, setRole] = useState<string | null>(initialRole);
  const [name, setName] = useState<string | null>(initialName);
  const [email, setEmail] = useState<string | null>(initialEmail);
  const [centreName, setCentreName] = useState<string | null>(initialCentreName);
  const [userId, setUserId] = useState<string | null>(initialUserId);
  const [permissions, setPermissions] = useState<string[]>(initialPermissions);
  const [mustChangePassword, setMustChangePassword] = useState<boolean>(initialMustChangePassword);

  const syncFromServer = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/me', {
        credentials: 'include',
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data?.authenticated && data.user) {
        const userRole =
          typeof data.user.role === 'object'
            ? data.user.role?.name
            : data.user.role;
        setRole(userRole || null);
        const computedName = data.user.firstName
          ? `${data.user.firstName} ${data.user.lastName || ''}`.trim()
          : (data.user.name || null);
        setName(computedName);
        setEmail(data.user.email || null);
        setUserId(data.user.id || null);
        setCentreName(data.user.centreName || null);
        if (typeof data.user.mustChangePassword === 'boolean') {
          setMustChangePassword(data.user.mustChangePassword);
        }

        let perms: string[] = [];
        if (Array.isArray(data.user.permissions)) {
          perms = data.user.permissions;
        } else if (Array.isArray(data.user.role?.permissions)) {
          perms = data.user.role.permissions
            .map((p: any) => p.permission?.action || p.action)
            .filter(Boolean);
        }
        setPermissions(perms);
      } else if (data && data.authenticated === false) {
        setRole(null);
        setName(null);
        setEmail(null);
        setUserId(null);
        setCentreName(null);
        setPermissions([]);
      }
    } catch {}
  }, []);

  // Sync state if server-rendered initial props change across router.refresh()
  useEffect(() => {
    if (initialRole !== undefined) setRole(initialRole);
    if (initialName !== undefined) setName(initialName);
    if (initialEmail !== undefined) setEmail(initialEmail);
    if (initialCentreName !== undefined) setCentreName(initialCentreName);
    if (initialUserId !== undefined) setUserId(initialUserId);
  }, [initialRole, initialName, initialEmail, initialCentreName, initialUserId]);

  useEffect(() => {
    // If state wasn't populated from server initial props, query the same-origin BFF /api/auth/me
    if (!role || permissions.length === 0) {
      syncFromServer();
    }
  }, [role, permissions.length, syncFromServer]);

  useEffect(() => {
    const handleAuthChanged = () => {
      syncFromServer();
    };
    window.addEventListener('educare:auth-changed', handleAuthChanged);
    return () => window.removeEventListener('educare:auth-changed', handleAuthChanged);
  }, [syncFromServer]);

  const hasPermission = useCallback(
    (moduleKey: string): boolean => {
      if (!moduleKey) return true;
      const normalizedRole = role ? role.toUpperCase().replace(/\s+/g, '_') : '';

      // Super Admin and Admin have complete bypass
      if (normalizedRole === 'SUPER_ADMIN' || normalizedRole === 'ADMIN') {
        return true;
      }

      // Public Learner strictly restricted to LIVE_CLASSES only
      if (normalizedRole === 'PUBLIC_LEARNER') {
        return moduleKey.toUpperCase() === 'LIVE_CLASSES';
      }

      // Default learner self-service access for enrolled students
      if (normalizedRole === 'STUDENT') {
        const studentModules = [
          'STUDENTS',
          'ASSIGNMENTS',
          'DOUBTS',
          'LIVE_CLASSES',
          'FEES',
          'EXAMS',
          'ESTUDY',
          'SYLLABUS',
          'CERTIFICATES',
          'REPORTS',
        ];
        if (studentModules.includes(moduleKey.toUpperCase())) {
          return true;
        }
      }

      return checkModulePermission(permissions, moduleKey);
    },
    [role, permissions]
  );

  return (
    <AuthContext.Provider
      value={{
        role,
        name,
        email,
        centreName,
        userId,
        permissions,
        mustChangePassword,
        setMustChangePassword,
        hasPermission,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
