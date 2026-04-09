import { Component } from '@angular/core';
import { AuthService } from '../../services/auth.service';
import { NotificationService } from '../../services/notification.service';
import { Router } from '@angular/router';

@Component({
  selector: 'app-login',
  templateUrl: './login.component.html'
})
export class LoginComponent {
  email = '';
  password = '';
  error = '';
  loading = false;

  constructor(
    private auth: AuthService,
    private notifService: NotificationService,
    private router: Router
  ) {}

  login() {
    this.error = '';
    this.loading = true;
    this.auth.login({
      email: this.email,
      password: this.password
    }).subscribe({
      next: () => {
        this.notifService.startPolling();
        this.router.navigate(['/']);
      },
      error: (err) => {
        this.error = err.error?.error || 'Login failed';
        this.loading = false;
      }
    });
  }
}