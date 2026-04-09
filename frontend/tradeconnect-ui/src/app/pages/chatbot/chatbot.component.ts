import { Component, ElementRef, ViewChild } from '@angular/core';
import { ApiService } from '../../services/api.service';

type ChatMessage = {
  from: 'user' | 'bob';
  text: string;
};

@Component({
  selector: 'app-chatbot',
  templateUrl: './chatbot.component.html',
  styleUrls: ['./chatbot.component.css']
})
export class ChatbotComponent {
  @ViewChild('chatContainer') chatContainer!: ElementRef;

  messages: ChatMessage[] = [
    { from: 'bob', text: 'Hi! I’m Bob the Builder 🤖. How can I help?' }
  ];

  userInput = '';
  isLoading = false;

  // keep a reference so we can close an active stream
  private stream?: EventSource;

  constructor(private api: ApiService) {}

  scrollToBottom(): void {
    setTimeout(() => {
      if (this.chatContainer?.nativeElement) {
        this.chatContainer.nativeElement.scrollTop =
          this.chatContainer.nativeElement.scrollHeight;
      }
    }, 0);
  }

  // Scroll so the TOP of the newest Bob message is visible
  scrollToLatestBobMessage(): void {
    setTimeout(() => {
      const container = this.chatContainer?.nativeElement;
      if (!container) return;

      const bobMessages = container.querySelectorAll('.bob-message');
      const lastBob = bobMessages[bobMessages.length - 1];

      if (lastBob) {
        lastBob.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 0);
  }

  send(): void {
    const text = this.userInput.trim();
    if (!text || this.isLoading) return;

    // Close any existing stream (safety)
    if (this.stream) {
      this.stream.close();
      this.stream = undefined;
    }

    // Add user's message
    this.messages.push({ from: 'user', text });

    // Clear input immediately
    this.userInput = '';

    // Add placeholder Bob message (we will append streamed chunks into this)
    const bobMsg: ChatMessage = { from: 'bob', text: '' };
    this.messages.push(bobMsg);

    this.isLoading = true;

    // First, move view to the bottom (so user sees Bob message appear),
    // then jump to the TOP of Bob’s message so they can read from the start.
    this.scrollToBottom();
    this.scrollToLatestBobMessage();

    // ✅ Use streaming endpoint (simulated streaming from backend)
    const es = this.api.streamMessage(text);
    this.stream = es;

    es.addEventListener('start', () => {
      // Stream started
    });

    // Receive chunks. IMPORTANT: do NOT force scroll-to-bottom on every chunk,
    // otherwise it will keep you at the bottom of the growing message.
    es.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data); // { chunk: "..." }
        if (payload?.chunk) bobMsg.text += payload.chunk;
      } catch {
        bobMsg.text += event.data;
      }
    };

    es.addEventListener('done', () => {
      this.isLoading = false;
      es.close();
      if (this.stream === es) this.stream = undefined;
    });

    es.addEventListener('error', () => {
      if (this.isLoading) {
        this.isLoading = false;
        bobMsg.text =
          bobMsg.text ||
          'Sorry — I had trouble streaming a response. Please try again.';
      }
      es.close();
      if (this.stream === es) this.stream = undefined;
    });
  }
}
