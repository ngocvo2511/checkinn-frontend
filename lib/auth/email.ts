/** Same rule as registration in user-service. */
export const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

export const INVALID_EMAIL_MESSAGE = 'Email không hợp lệ. Hãy nhập địa chỉ như ten@example.com.';
