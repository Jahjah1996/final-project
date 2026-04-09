import { Component } from '@angular/core';
import { AuthService } from '../../services/auth.service';
import { NotificationService } from '../../services/notification.service';
import { ApiService } from '../../services/api.service';
import { Router } from '@angular/router';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-register',
  templateUrl: './register.component.html'
})
export class RegisterComponent {
  full_name = '';
  email = '';
  password = '';
  role: 'CUSTOMER' | 'TASKER' = 'CUSTOMER';
  avatar_url = '';
  qualifications = '';
  uploadingAvatar = false;
  uploadingQualification = false;
  error = '';
  loading = false;

  constructor(
    private auth: AuthService,
    private notifService: NotificationService,
    private api: ApiService,
    private router: Router
  ) {}

  register() {
    this.error = '';
    
    // Allow registering without avatar; backend handles assignment of default avatar

    if (this.role === 'TASKER' && (!this.qualifications || !this.qualifications.trim())) {
      this.error = 'Please provide your qualifications and certifications.';
      return;
    }

    this.loading = true;

    this.auth
      .register({
        full_name: this.full_name,
        email: this.email,
        password: this.password,
        role: this.role,
        avatar_url: this.avatar_url,
        qualifications: this.qualifications
      })
      .subscribe({
        next: () => {
          if (this.role === 'TASKER') {
            this.loading = false;
            alert('Your application has been submitted and is pending admin approval. You will be notified via email once approved.');
            this.router.navigate(['/login']);
          } else {
            // Auto-login after successful registration
            this.auth.login({ email: this.email, password: this.password }).subscribe({
              next: () => {
                this.notifService.startPolling();
                this.router.navigate(['/']);
              },
              error: () => {
                this.router.navigate(['/login']);
              }
            });
          }
        },
        error: (err) => {
          this.error = err.error?.error || 'Registration failed';
          this.loading = false;
        }
      });
  }

  onAvatarSelected(event: any): void {
    const file = event.target.files[0];
    if (file) {
      this.uploadingAvatar = true;
      this.error = '';
      this.api.uploadFile(file).subscribe({
        next: (res) => {
          this.avatar_url = res.url;
          this.uploadingAvatar = false;
        },
        error: () => {
          this.error = 'Failed to upload photo.';
          this.uploadingAvatar = false;
        }
      });
    }
  }

  onQualificationSelected(event: any): void {
    const file = event.target.files[0];
    if (file) {
      this.uploadingQualification = true;
      this.error = '';
      this.api.uploadFile(file).subscribe({
        next: (res) => {
          this.qualifications = res.url;
          this.uploadingQualification = false;
        },
        error: () => {
          this.error = 'Failed to upload document.';
          this.uploadingQualification = false;
        }
      });
    }
  }

  getImageUrl(path: string): string {
    if (!path) return '';
    if (path.startsWith('http') || path.startsWith('/assets/')) return path;
    return environment.apiUrl.replace('/api', '') + path;
  }
}
