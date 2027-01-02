import { toE164Phone } from './contact-phone.ts';

/** Contact rules of a booking, shared by the booking page and the chat card. Each returns the error text, or '' when valid. */
export const validateName = (value: string) => {
  if (!value.trim()) {
    return "Họ tên là phần bắt buộc";
  }
  if (value.trim().length < 2) {
    return "Họ tên tối thiểu là 2";
  }
  const nameRegex = /^[a-zA-Z\s]+$/;
  if (!nameRegex.test(value.trim())) {
    return "Rất tiếc, vui lòng chỉ nhập chữ (a-z)";
  }
  return "";
};

export const validateEmail = (value: string) => {
  if (!value.trim()) {
    return "Email là phần bắt buộc";
  }
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(value.trim())) {
    return "Email không hợp lệ";
  }
  return "";
};

export const validatePhone = (value: string) => {
  if (!value.trim()) {
    return "Điện thoại là phần bắt buộc";
  }
  if (!toE164Phone(value)) {
    return "Số điện thoại không hợp lệ (ví dụ 912345678 hoặc +84912345678)";
  }
  return "";
};

/** A profile name in the form the name rule accepts: no accents, Đ as D. */
export const withoutAccents = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd').replaceAll('Đ', 'D');
