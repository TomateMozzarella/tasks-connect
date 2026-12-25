// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  htmlToMarkdown,
  markdownToHtml,
  resetChecklistsInMarkdown,
  sanitizeHtml,
  sanitizeUrl
} from '../markdown';
import { parseMarkdownImport } from '../mdImport';

describe('markdown bidirectional roundtrip & sanitization', () => {
  it('roundtrips headings, checklists, tables, links, and ==highlights==', () => {
    const source = [
      '## Vorbereitung',
      '',
      '==Vor dem Start unbedingt die erste Schicht prüfen.==',
      '',
      'Aktuelles [Druckprofil](https://example.org/petg) verwenden.',
      '',
      '- [ ] Druckbett reinigen',
      '- [x] Filament einlegen',
      '',
      '| Material | Düse | Bett |',
      '| --- | --- | --- |',
      '| PETG | 240 °C | 85 °C |'
    ].join('\n');

    const html = markdownToHtml(source);
    expect(html).toContain('<h2>Vorbereitung</h2>');
    expect(html).toContain('<mark data-task-highlight="yellow">Vor dem Start unbedingt die erste Schicht prüfen.</mark>');
    expect(html).toContain('<a href="https://example.org/petg" target="_blank" rel="noopener noreferrer">Druckprofil</a>');
    expect(html).toContain('<ul data-checklist="true">');
    expect(html).toContain('<table>');

    const roundtripped = htmlToMarkdown(html);
    expect(roundtripped).toBe(source);

    // Second pass must remain identical
    expect(htmlToMarkdown(markdownToHtml(roundtripped))).toBe(source);
  });

  it('blocks unsafe link schemes and strips XSS payloads', () => {
    expect(sanitizeUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(sanitizeUrl('https://prusa3d.com')).toBe('https://prusa3d.com/');
    expect(sanitizeUrl('mailto:ops@example.org')).toBe('mailto:ops@example.org');

    const mdWithXss = 'Klick [hier](javascript:alert(1)) und <script>alert(2)</script>';
    const rendered = markdownToHtml(mdWithXss);
    expect(rendered).not.toContain('javascript:');
    expect(rendered).not.toContain('<script>');
    expect(rendered).toContain('Klick hier');

    const cleanedHtml = sanitizeHtml('<p onclick="evil()">Hallo <a href="javascript:evil()">Bad</a><script>x()</script></p>');
    expect(cleanedHtml).not.toContain('onclick');
    expect(cleanedHtml).not.toContain('javascript:');
    expect(cleanedHtml).not.toContain('<script>');
  });

  it('roundtrips multi-color and custom hex marker highlights', () => {
    const md =
      'Normal ==Gelb== und =={green}Grün== sowie =={blue}Blau== und =={pink}Pink== und =={orange}Orange== und =={#14b8a6}Türkis==';
    const html = markdownToHtml(md);
    expect(html).toContain('<mark data-task-highlight="yellow">Gelb</mark>');
    expect(html).toContain('<mark data-task-highlight="green">Grün</mark>');
    expect(html).toContain('<mark data-task-highlight="blue">Blau</mark>');
    expect(html).toContain('<mark data-task-highlight="pink">Pink</mark>');
    expect(html).toContain('<mark data-task-highlight="orange">Orange</mark>');
    expect(html).toContain('<mark data-task-highlight="#14b8a6" style="--mark-color: #14b8a6">Türkis</mark>');
    expect(htmlToMarkdown(html)).toBe(md);
  });

  it('roundtrips strikethrough and collapsible details blocks', () => {
    const md = [
      '### Hinweise',
      '',
      'Alter Wert ~~215 °C~~ neuer Wert **230 °C**.',
      '',
      '<details>',
      '<summary>Erweiterte Einstellungen</summary>',
      '',
      '- Rückzug: 0.8 mm',
      '- Lüfter: 40 %',
      '</details>'
    ].join('\n');

    const html = markdownToHtml(md);
    expect(html).toContain('<h3>Hinweise</h3>');
    expect(html).toContain('<del>215 °C</del>');
    expect(html).toContain('<details open><summary>Erweiterte Einstellungen</summary>');
    expect(htmlToMarkdown(html)).toBe(md);
  });

  it('roundtrips code blocks, blockquotes, horizontal rules, and resets checklists', () => {
    const md = [
      '> Wichtiger Hinweis vor dem Druck.',
      '',
      '---',
      '',
      '```gcode',
      'M104 S215',
      'G28',
      '```',
      '',
      '- [x] Erster Schritt',
      '- [ ] Zweiter Schritt'
    ].join('\n');

    const html = markdownToHtml(md);
    expect(html).toContain('<blockquote><p>Wichtiger Hinweis vor dem Druck.</p></blockquote>');
    expect(html).toContain('<hr />');
    expect(html).toContain('<pre data-lang="gcode"><code>M104 S215\nG28</code></pre>');
    expect(htmlToMarkdown(html)).toBe(md);

    const reset = resetChecklistsInMarkdown(md);
    expect(reset).toContain('- [ ] Erster Schritt');
    expect(reset).not.toContain('- [x]');
  });

  it('parses exported and simple Markdown files on import', () => {
    const exported = [
      '# Wartung',
      '',
      '## [ ] Düse wechseln 📌',
      '',
      '_Priorität: high · Fällig: 2026-12-28 · Drucker: MK4S · Projekt: Wartung_',
      '',
      '- [ ] Filament entladen',
      '',
      '## [x] Bett reinigen',
      '',
      'Mit IPA abwischen.'
    ].join('\n');

    const parsed = parseMarkdownImport(exported);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toMatchObject({
      title: 'Düse wechseln',
      completed: false,
      pinned: true,
      priority: 'high',
      dueDate: '2026-12-28',
      printerName: 'MK4S',
      project: 'Wartung',
      descriptionMarkdown: '- [ ] Filament entladen'
    });
    expect(parsed[1]).toMatchObject({
      title: 'Bett reinigen',
      completed: true,
      descriptionMarkdown: 'Mit IPA abwischen.'
    });

    const simple = parseMarkdownImport('- [ ] Aufgabe A\n- [x] Aufgabe B');
    expect(simple).toHaveLength(2);
    expect(simple[0].title).toBe('Aufgabe A');
    expect(simple[1].completed).toBe(true);
  });
});
