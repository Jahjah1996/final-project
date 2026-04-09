import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { tap } from 'rxjs/operators';
import { environment } from '../../environments/environment';

type AppRole = 'CUSTOMER' | 'TASKER' | 'ADMIN' | '';

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private API = `${environment.apiUrl}/users`;

  constructor(private http: HttpClient) {}

  register(data: any) {
    return this.http.post(`${this.API}/register`, data);
  }

  login(data: any) {
    return this.http.post<any>(`${this.API}/login`, data).pipe(
      tap((res) => {
        localStorage.setItem('token', res.token);
        localStorage.setItem('user', JSON.stringify(res.user));
      })
    );
  }

  logout() {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
  }

  isLoggedIn() {
    const token = this.getToken();
    if (!token) return false;
    // Validate that the token is not expired before trusting it
    return !this.isTokenExpired(token);
  }

  getUser() {
    try {
      return JSON.parse(localStorage.getItem('user') || '{}');
    } catch {
      return {};
    }
  }

  getUserId(): number | null {
    const id = Number(this.getUser()?.id);
    return Number.isInteger(id) && id > 0 ? id : null;
  }

  getRole(): AppRole {
    const role = (this.getUser()?.role || '').toString().trim().toUpperCase();
    if (role === 'TASKER') return 'TASKER';
    if (role === 'CUSTOMER') return 'CUSTOMER';
    if (role === 'ADMIN') return 'ADMIN';
    return '';
  }

  isTasker(): boolean {
    return this.getRole() === 'TASKER';
  }

  isCustomer(): boolean {
    return this.getRole() === 'CUSTOMER';
  }

  getToken() {
    return localStorage.getItem('token');
  }

  /**
   * Decode JWT expiry without a library.
   * Returns true if the token is expired or malformed.
   */
  isTokenExpired(token: string): boolean {
    try {
      const parts = token.split('.');
      if (parts.length !== 3) return true;
      const payload = JSON.parse(atob(parts[1]));
      if (!payload.exp) return false; // No expiry = treat as valid
      // Add a 10-second buffer so we don't send requests with tokens about to expire
      return Date.now() >= (payload.exp - 10) * 1000;
    } catch {
      return true;
    }
  }
}
