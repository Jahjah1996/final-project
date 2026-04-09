import { Injectable, OnDestroy } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';

@Injectable({ providedIn: 'root' })
export class NotificationService implements OnDestroy {
  readonly unreadCount$ = new BehaviorSubject<number>(0);

  private pollInterval: any = null;

  constructor(private api: ApiService, private auth: AuthService) {}

  /** Call when user logs in */
  startPolling(): void {
    this.fetchUnreadCount();
    if (!this.pollInterval) {
      this.pollInterval = setInterval(() => {
        if (this.auth.isLoggedIn()) {
          this.fetchUnreadCount();
        }
      }, 15_000);
    }
  }

  /** Call when user logs out */
  stopPolling(): void {
    if (this.pollInterval) {
      clearInterval(this.pollInterval);
      this.pollInterval = null;
    }
    this.unreadCount$.next(0);
  }

  fetchUnreadCount(): void {
    if (!this.auth.isLoggedIn()) return;
    this.api.getNotificationUnreadCount().subscribe({
      next: (res) => this.unreadCount$.next(res.count),
      error: () => {}
    });
  }

  getNotifications() {
    return this.api.getNotifications();
  }

  markRead(id: number) {
    return this.api.markNotificationRead(id);
  }

  markAllRead() {
    return this.api.markAllNotificationsRead();
  }

  ngOnDestroy(): void {
    this.stopPolling();
  }
}
