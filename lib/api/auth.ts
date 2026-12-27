import { ApiRequestError, bookingFetch, responseError, transportError } from './request-error.ts';
const API_ROOT = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8080';
const API_BASE_URL = `${API_ROOT}/api/auth`;

export interface AuthResponse {
  token: string;
  userId: string;
  email: string;
  fullName: string;
  role: string;
  emailVerified?: boolean;
  expiresIn?: number;
}

export interface RegisterData {
  username: string;
  email: string;
  password: string;
  fullName: string;
}

export interface RegisterResult {
  email: string;
  verificationRequired: true;
}

export interface LoginData {
  usernameOrEmail: string;
  password: string;
}

export type VerifyOtpResponse = { verified: boolean; message: string; email: string } & Partial<AuthResponse>;

export async function authError(response: Response, fallback: string): Promise<ApiRequestError> {
  const base = await responseError(response.clone());
  if (response.status >= 500) return new ApiRequestError(response.status, base.code, fallback, base.requestId);
  let message = '';
  try {
    const text = await response.text();
    try {
      const json: unknown = JSON.parse(text);
      if (json && typeof json === 'object' && !Array.isArray(json)) {
        const body = json as { message?: unknown; error?: unknown };
        message = [body.message, body.error].find((v): v is string => typeof v === 'string' && v.trim() !== '') ?? '';
      }
    } catch {
      if (text.trim() && !/^\s*[<{\[]/.test(text) && text.length <= 1000) message = text.trim();
    }
  } catch { /* an unreadable body keeps the fallback */ }
  return new ApiRequestError(response.status, base.code, message || fallback, base.requestId, base.fieldErrors, base.retryAfterSeconds);
}

export const authApi = {
  register: async (data: RegisterData): Promise<RegisterResult> => {
    const response = await bookingFetch(`${API_BASE_URL}/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(data),
    });

    if (!response.ok) throw await authError(response, 'Đăng ký thất bại');

    return response.json();
  },

  registerOwner: async (data: RegisterData): Promise<RegisterResult> => {
    const response = await bookingFetch(`${API_BASE_URL}/register-owner`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(data),
    });

    if (!response.ok) throw await authError(response, 'Đăng ký thất bại');

    return response.json();
  },

  login: async (data: LoginData): Promise<AuthResponse> => {
    const response = await bookingFetch(`${API_BASE_URL}/login`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(data),
    });

    if (!response.ok) throw await authError(response, 'Đăng nhập thất bại');

    return response.json();
  },

  logout: async (token?: string | null): Promise<void> => {
    // Plain fetch on purpose: the refresh-aware transport would swap in the stored token and could retry,
    // but logout must revoke exactly the token the caller passed.
    let response: Response;
    try {
      response = await fetch(`${API_BASE_URL}/logout`, {
        method: 'POST',
        credentials: 'include',
        headers: token ? { 'Authorization': `Bearer ${token}` } : {},
        signal: AbortSignal.timeout(15000),
      });
    } catch (error) {
      throw transportError(error);
    }

    if (!response.ok) throw await authError(response, 'Logout failed');
  },

  changePassword: async (currentPassword: string, newPassword: string, token: string): Promise<void> => {
      const response = await bookingFetch(`${API_ROOT}/api/user/change-password`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({
        currentPassword,
        newPassword
      })
    });

    if (!response.ok) throw await authError(response, 'Không thể đổi mật khẩu');
  },

  verifyOtp: async (email: string, otpCode: string, purpose?: 'REGISTER'): Promise<VerifyOtpResponse> => {
    const response = await bookingFetch(`${API_BASE_URL}/otp/verify`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(purpose ? { email, otpCode, purpose } : { email, otpCode }),
    });

    if (!response.ok) throw await authError(response, 'Xác thực OTP thất bại');

    const body = await response.json();
    // A REGISTER verification that opens a session answers with the login body, which has no `verified` flag.
    return { ...body, verified: body.verified === true || Boolean(body.token) };
  },

  resendOtp: async (email: string): Promise<{ success: boolean; message: string }> => {
    const response = await bookingFetch(`${API_BASE_URL}/otp/resend?email=${encodeURIComponent(email)}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) throw await authError(response, 'Không thể gửi lại OTP');

    return response.json();
  },

  forgotPassword: async (email: string): Promise<{ success: boolean; message: string }> => {
    const response = await bookingFetch(`${API_BASE_URL}/forgot-password?email=${encodeURIComponent(email)}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) throw await authError(response, 'Không thể gửi yêu cầu đặt lại mật khẩu');

    return response.json();
  },

  resetPassword: async (email: string, otpCode: string, newPassword: string): Promise<{ success: boolean; message: string }> => {
    const response = await bookingFetch(`${API_BASE_URL}/reset-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email, otpCode, newPassword }),
    });

    if (!response.ok) throw await authError(response, 'Không thể đặt lại mật khẩu');

    return response.json();
  },
};
