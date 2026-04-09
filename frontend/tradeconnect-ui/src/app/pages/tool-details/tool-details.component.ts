import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiService } from '../../services/api.service';
import { AuthService } from '../../services/auth.service';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-tool-details',
  templateUrl: './tool-details.component.html'
})
export class ToolDetailsComponent implements OnInit {
  tool: any = null;
  loading = true;
  errorMsg = '';
  currentUserId: number | null = null;

  constructor(
    private route: ActivatedRoute,
    private api: ApiService,
    private router: Router,
    private auth: AuthService
  ) {}

  ngOnInit(): void {
    this.currentUserId = this.auth.getUserId();

    const id = Number(this.route.snapshot.paramMap.get('id'));
    this.api.getToolById(id).subscribe({
      next: (data) => {
        this.tool = data;
        this.loading = false;
      },
      error: () => {
        this.errorMsg = 'Tool not found.';
        this.loading = false;
      }
    });
  }

  contactSeller(): void {
    if (!this.currentUserId) return;

    const sellerId = Number(this.tool?.seller_id || this.tool?.owner_id);
    if (!sellerId) return;

    if (this.currentUserId === sellerId) {
      alert("You can't message yourself");
      return;
    }

    this.api
      .createConversation({
        tool_id: this.tool.id,
        seller_id: sellerId
      })
      .subscribe((convo) => {
        this.router.navigate(['/conversation', convo.id]);
      });
  }

  getImageUrl(path: string): string {
    return environment.apiUrl.replace('/api', '') + path;
  }
}
