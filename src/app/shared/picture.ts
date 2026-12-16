import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';

/** Team logo or player photo. Shows a default picture when the file is missing. */
@Component({
  selector: 'app-picture',
  template: `<img [src]="shown()" [alt]="alt()" loading="lazy" (error)="failedSrc.set(src())" />`,
  styles: `
    :host {
      display: block;
      flex: none;
      overflow: hidden;
    }
    img {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Picture {
  readonly src = input<string | undefined>('');
  readonly alt = input('');
  readonly kind = input<'team' | 'player'>('team');
  protected readonly failedSrc = signal<string | undefined>(undefined);

  protected readonly shown = computed(() => {
    const src = this.src();
    return src && src !== this.failedSrc() ? src : `images/${this.kind()}s/default.svg`;
  });
}
