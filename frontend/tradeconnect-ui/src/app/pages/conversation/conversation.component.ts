import { Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { ApiService } from '../../services/api.service';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-conversation',
  templateUrl: './conversation.component.html'
})
export class ConversationComponent implements OnInit, OnDestroy {
  @ViewChild('thread') thread!: ElementRef;

  currentUserId: number | null = null;
  conversationId!: number;

  messages: any[] = [];
  text = '';
  loading = true;
  sending = false;

  private poll?: ReturnType<typeof setInterval>;
  private lastMessageCount = 0;

  constructor(
    private route: ActivatedRoute,
    private api: ApiService,
    private auth: AuthService
  ) {}

  ngOnInit(): void {
    this.currentUserId = this.auth.getUserId();
    this.conversationId = Number(this.route.snapshot.paramMap.get('id'));

    this.loadMessages(true);
    // Poll every 3s; only auto-scroll if new messages arrived
    this.poll = setInterval(() => this.loadMessages(false), 3000);
  }

  ngOnDestroy(): void {
    if (this.poll) clearInterval(this.poll);
  }

  loadMessages(forceScroll = false): void {
    this.api.getConversationMessages(this.conversationId).subscribe((data) => {
      const newCount = Array.isArray(data) ? data.length : 0;
      const hasNew = newCount > this.lastMessageCount;
      this.lastMessageCount = newCount;
      this.messages = data;
      this.loading = false;

      // Scroll to bottom on first load, if we sent a message, or if new messages arrived
      if (forceScroll || hasNew) {
        this.scrollToBottom();
      }
    });
  }

  scrollToBottom(): void {
    setTimeout(() => {
      if (this.thread?.nativeElement) {
        this.thread.nativeElement.scrollTop = this.thread.nativeElement.scrollHeight;
      }
    }, 50);
  }

  send(): void {
    const msg = this.text.trim();
    if (!msg || this.sending) return;

    this.text = '';
    this.sending = true;

    this.api
      .sendConversationMessage(this.conversationId, { message: msg })
      .subscribe({
        next: () => {
          this.sending = false;
          this.loadMessages(true);
        },
        error: () => {
          this.sending = false;
          // Re-populate the textarea so the user doesn't lose their message
          this.text = msg;
        }
      });
  }
}
