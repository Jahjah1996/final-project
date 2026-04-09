import { Component, ElementRef, HostListener, OnDestroy, OnInit } from '@angular/core';
import { Subscription } from 'rxjs';
import { Router } from '@angular/router';
import { AuthService } from './services/auth.service';
import { NotificationService } from './services/notification.service';

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.css']
})
export class AppComponent implements OnInit, OnDestroy {
  menuOpen = false;
  bellOpen = false;
  unreadCount = 0;
  notifications: any[] = [];
  loadingNotifs = false;

  private countSub?: Subscription;

  constructor(
    public auth: AuthService,
    public notifService: NotificationService,
    private router: Router,
    private elRef: ElementRef
  ) {}

  ngOnInit(): void {
    this.countSub = this.notifService.unreadCount$.subscribe(n => this.unreadCount = n);
    if (this.auth.isLoggedIn()) {
      this.notifService.startPolling();
    }
  }

  toggleBell(): void {
    this.bellOpen = !this.bellOpen;
    if (this.bellOpen) {
      this.loadNotifications();
    }
  }

  closeBell(): void {
    this.bellOpen = false;
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (this.bellOpen && !this.elRef.nativeElement.contains(event.target)) {
      this.bellOpen = false;
    }
  }

  loadNotifications(): void {
    this.loadingNotifs = true;
    this.notifService.getNotifications().subscribe({
      next: (data) => {
        this.notifications = data;
        this.loadingNotifs = false;
      },
      error: () => { this.loadingNotifs = false; }
    });
  }

  markRead(notif: any): void {
    if (notif.is_read) return;
    this.notifService.markRead(notif.id).subscribe(() => {
      notif.is_read = 1;
      this.notifService.fetchUnreadCount();
    });
  }

  markAllRead(): void {
    this.notifService.markAllRead().subscribe(() => {
      this.notifications.forEach(n => n.is_read = 1);
      this.notifService.unreadCount$.next(0);
    });
  }

  logout(): void {
    this.notifService.stopPolling();
    this.auth.logout();
    this.bellOpen = false;
    this.menuOpen = false;
    this.router.navigate(['/login']);
  }

  ngOnDestroy(): void {
    this.countSub?.unsubscribe();
  }
}
