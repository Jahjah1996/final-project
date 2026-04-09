import { Component, OnInit } from '@angular/core';
import { ApiService } from '../../services/api.service';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-inbox',
  templateUrl: './inbox.component.html'
})
export class InboxComponent implements OnInit {
  currentUserId: number | null = null;
  role: string = '';
  conversations: any[] = [];
  loading = true;

  constructor(private api: ApiService, private auth: AuthService) {}

  ngOnInit(): void {
    this.currentUserId = this.auth.getUserId();
    this.role = this.auth.getRole();
    if (!this.currentUserId) {
      this.loading = false;
      return;
    }

    this.api.getInbox(this.currentUserId).subscribe({
      next: (data) => {
        this.conversations = data;
        this.loading = false;
      },
      error: () => {
        this.loading = false;
      }
    });
  }
}
