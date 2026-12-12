import { useState, useEffect, useCallback } from 'react';
import { ApiRequestError } from '@/lib/api/request-error';
import { authApi } from '@/lib/api/auth';
import { authUser, readAuth, storeAuth, type AuthUser } from '@/lib/auth/session';
import { clearLegacyKeys, clearSession, readToken, writeSession, AUTH_CHANGED } from '@/lib/auth/token-store';
import { rescheduleSessionRefresh, startSessionRefresh, stopSessionRefresh } from '@/lib/api/authed-fetch';

// A token refresh re-announces the same identity; keeping the old object stops effects keyed on `user` from refetching.
const sameIdentity=(a: AuthUser | null,b: AuthUser | null) => a===b || (!!a && !!b && a.userId===b.userId && a.role===b.role && a.email===b.email && a.fullName===b.fullName && a.avatar===b.avatar && a.emailVerified===b.emailVerified);
export const LOGOUT_FAILED='checkinn:logout-failed';
const announce=() => window.dispatchEvent(new Event(AUTH_CHANGED));
export function useAuth() {
  const [user,setUser]=useState<AuthUser | null>(null);
  const [loading,setLoading]=useState(true);
  useEffect(() => {
    clearLegacyKeys(localStorage,sessionStorage);
    const read=() => { const current=readAuth(localStorage); if (!current) clearSession(localStorage);setUser(previous => sameIdentity(previous,current)?previous:current);setLoading(false); };
    read();startSessionRefresh();window.addEventListener(AUTH_CHANGED,read);window.addEventListener('storage',read);
    return () => {window.removeEventListener(AUTH_CHANGED,read);window.removeEventListener('storage',read);};
  },[]);
  const login=useCallback(async (data: unknown) => {
    const internal=authUser(data);
    if (!internal) throw new Error('Phản hồi đăng nhập không hợp lệ. Vui lòng thử lại.');
    const expiresIn=(data as {expiresIn?: unknown}).expiresIn;
    writeSession(localStorage,internal,typeof expiresIn==='number'?expiresIn:undefined);announce();rescheduleSessionRefresh();
  },[]);
  const logout=useCallback(async (): Promise<boolean> => {
    stopSessionRefresh();
    const token=readToken(localStorage);
    try {await authApi.logout(token);}
    catch (error) {
      // 400/401 mean the server no longer honours this token, so there is nothing left to revoke. Anything else may leave the token live.
      const settled=error instanceof ApiRequestError && (error.status===400 || error.status===401);
      if (!settled) {rescheduleSessionRefresh();window.dispatchEvent(new Event(LOGOUT_FAILED));return false;}
    }
    clearSession(localStorage);announce();return true;
  },[]);
  const updateUser=useCallback((data: Partial<AuthUser>) => {
    const current=readAuth(localStorage);if (!current) return;
    storeAuth(localStorage,{...current,...data,userId:current.userId,role:current.role,token:current.token,provider:current.provider});announce();
  },[]);
  const hasRole=useCallback((role: string | string[]) => !!user && (Array.isArray(role)?role.includes(user.role):role===user.role),[user]);
  return {user,isLoading:loading,login,logout,updateUser,hasRole,isAuthenticated:!!user};
}
