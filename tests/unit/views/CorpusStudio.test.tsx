import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { CorpusStudio } from '../../../src/views/CorpusStudio';
import { db } from '../../../src/storage/db';

describe('CorpusStudio View (TDD)', () => {
  beforeEach(async () => {
    await db.articles.clear();
    await db.audios.clear();
    await db.drillLogs.clear();
  });

  it('defaults to AI Spoken Translation as the first tab and allows switching to Direct Foreign Text', () => {
    render(<CorpusStudio onCancel={vi.fn()} onStartDrill={vi.fn()} />);

    const aiBtn = screen.getByRole('button', { name: 'AI Spoken Translation' });
    const directBtn = screen.getByRole('button', { name: 'Direct Foreign Text' });

    // Assert AI Spoken Translation appears before Direct Foreign Text in DOM
    expect(aiBtn.compareDocumentPosition(directBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // Assert AI Spoken Translation is default (aria-pressed=true)
    expect(aiBtn.getAttribute('aria-pressed')).toBe('true');
    expect(directBtn.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByRole('button', { name: 'Translate to Spoken Target' })).toBeDefined();

    // Switch to Direct Foreign Text
    fireEvent.click(directBtn);
    expect(directBtn.getAttribute('aria-pressed')).toBe('true');
    expect(aiBtn.getAttribute('aria-pressed')).toBe('false');
    const directArea = screen.getByPlaceholderText('Enter or paste foreign text here...');
    expect(directArea).toBeDefined();
    expect(directArea.className).toContain('resize-y');
    expect(directArea.className).not.toContain('resize-none');
  });

  it('allows text input and title customization', () => {
    render(<CorpusStudio onCancel={vi.fn()} onStartDrill={vi.fn()} />);

    const titleInput = screen.getByPlaceholderText('Enter drill title (optional)');
    fireEvent.change(titleInput, { target: { value: 'Pedido en Restaurante' } });
    expect((titleInput as HTMLInputElement).value).toBe('Pedido en Restaurante');

    const sourceArea = screen.getByPlaceholderText('Enter original text or expression draft to translate into idiomatic spoken target text...');
    expect(sourceArea.className).toContain('resize-y');
    expect(sourceArea.className).not.toContain('resize-none');
    fireEvent.change(sourceArea, { target: { value: 'Una mesa para dos, por favor.' } });
    expect((sourceArea as HTMLTextAreaElement).value).toBe('Una mesa para dos, por favor.');

    const targetArea = screen.getByPlaceholderText('Translated spoken target text will appear here...');
    expect(targetArea.className).toContain('resize-y');
    expect(targetArea.className).not.toContain('resize-none');
    fireEvent.change(targetArea, { target: { value: 'A table for two, please.' } });
    expect((targetArea as HTMLTextAreaElement).value).toBe('A table for two, please.');
  });

  it('saves article and triggers onStartDrill', async () => {
    const drillSpy = vi.fn();
    render(<CorpusStudio onCancel={vi.fn()} onStartDrill={drillSpy} />);

    const titleInput = screen.getByPlaceholderText('Enter drill title (optional)');
    fireEvent.change(titleInput, { target: { value: 'Cafe drill' } });

    const textArea = screen.getByPlaceholderText('Translated spoken target text will appear here...');
    fireEvent.change(textArea, { target: { value: 'Dos cafés solos, gracias.' } });

    const submitBtn = screen.getByRole('button', { name: 'Save and Start Drill' });
    fireEvent.click(submitBtn);

    await waitFor(async () => {
      expect(drillSpy).toHaveBeenCalledTimes(1);
      const articleId = drillSpy.mock.calls[0]?.[0];
      const saved = await db.articles.get(articleId);
      expect(saved?.title).toBe('Cafe drill');
      expect(saved?.targetText).toBe('Dos cafés solos, gracias.');
      expect(saved?.mode).toBe('translate_needed');
    });
  });

  it('triggers AI translation in default AI Spoken Translation mode', async () => {
    render(<CorpusStudio onCancel={vi.fn()} onStartDrill={vi.fn()} />);

    const sourceArea = screen.getByPlaceholderText('Enter original text or expression draft to translate into idiomatic spoken target text...');
    fireEvent.change(sourceArea, { target: { value: '买单，谢谢。' } });

    // Mock fetch for translation with leading thinking block
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        content: [
          { type: 'thinking', thinking: 'Reasoning about natural phrasing...' },
          { type: 'text', text: 'La cuenta, por favor.' },
        ],
      }),
    } as Response);

    const translateBtn = screen.getByRole('button', { name: 'Translate to Spoken Target' });
    fireEvent.click(translateBtn);

    await waitFor(() => {
      const targetArea = screen.getByPlaceholderText('Translated spoken target text will appear here...') as HTMLTextAreaElement;
      expect(targetArea.value).toBe('La cuenta, por favor.');
    });

    const sentBody = JSON.parse(String((fetchSpy.mock.calls[0]?.[1] as { body: string }).body));
    expect(sentBody.max_tokens).toBe(4096);
    expect('output_config' in sentBody).toBe(false);
  });

  it('calls onCancel when cancel button is clicked', () => {
    const cancelSpy = vi.fn();
    render(<CorpusStudio onCancel={cancelSpy} onStartDrill={vi.fn()} />);

    const cancelBtn = screen.getByRole('button', { name: 'Cancel' });
    fireEvent.click(cancelBtn);
    expect(cancelSpy).toHaveBeenCalledTimes(1);
  });

  it('handles language and target reps selection, file parsing and audio upload without in-app TTS button', async () => {
    render(<CorpusStudio onCancel={vi.fn()} onStartDrill={vi.fn()} />);

    // In current version, in-app TTS generation button must not be present
    expect(screen.queryByRole('button', { name: /Generate AI Voice/i })).toBeNull();
    expect(screen.getByText(/Upload Reference Audio/i)).toBeDefined();

    // Select target language
    const langSelect = screen.getByLabelText('Target Language') as HTMLSelectElement;
    fireEvent.change(langSelect, { target: { value: 'en-US' } });
    expect(langSelect.value).toBe('en-US');

    // Select target count
    const countSelect = screen.getByLabelText('Muscle Memory Target Reps') as HTMLSelectElement;
    fireEvent.change(countSelect, { target: { value: '300' } });
    expect(countSelect.value).toBe('300');

    // Switch to Direct Foreign Text tab for .txt file import
    fireEvent.click(screen.getByRole('button', { name: 'Direct Foreign Text' }));

    // Test text file upload
    const txtInput = document.querySelector('input[type="file"][accept=".txt"]') as HTMLInputElement;
    const txtFile = new File(['Imported text content'], 'test.txt', { type: 'text/plain' });
    fireEvent.change(txtInput, { target: { files: [txtFile] } });

    await waitFor(() => {
      const targetArea = screen.getByPlaceholderText('Enter or paste foreign text here...') as HTMLTextAreaElement;
      expect(targetArea.value).toBe('Imported text content');
    });

    // Test audio upload
    const audioInput = document.querySelector('input[type="file"][accept="audio/*"]') as HTMLInputElement;
    const audioFile = new File(['fake-mp3-bytes'], 'speech.mp3', { type: 'audio/mpeg' });
    fireEvent.change(audioInput, { target: { files: [audioFile] } });

    await waitFor(() => {
      expect(screen.getByText(/Audio Ready/i)).toBeDefined();
    });
  });

  it('loads existing drill in edit mode and saves updates without losing repetition count', async () => {
    await db.articles.add({
      id: 'art-edit-existing',
      title: 'Original Title',
      sourceText: 'Hello original',
      targetText: 'Hola original',
      sourceLang: 'en-US',
      targetLang: 'es-ES',
      mode: 'translate_needed',
      targetCount: 500,
      currentCount: 142,
      createdAt: 1000,
      updatedAt: 1000,
      isArchived: 0,
    });

    const drillSpy = vi.fn();
    render(<CorpusStudio editArticleId="art-edit-existing" onCancel={vi.fn()} onStartDrill={drillSpy} />);

    // Check header and button
    expect(await screen.findByText('Edit Drill')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Save Changes' })).toBeDefined();

    // Verify existing fields pre-filled once async data is loaded
    await waitFor(() => {
      const titleInput = screen.getByPlaceholderText('Enter drill title (optional)') as HTMLInputElement;
      expect(titleInput.value).toBe('Original Title');
    });

    const titleInput = screen.getByPlaceholderText('Enter drill title (optional)') as HTMLInputElement;
    const sourceArea = screen.getByPlaceholderText('Enter original text or expression draft to translate into idiomatic spoken target text...') as HTMLTextAreaElement;
    expect(sourceArea.value).toBe('Hello original');

    const targetArea = screen.getByPlaceholderText('Translated spoken target text will appear here...') as HTMLTextAreaElement;
    expect(targetArea.value).toBe('Hola original');

    // Modify fields
    fireEvent.change(titleInput, { target: { value: 'Updated Title' } });
    fireEvent.change(sourceArea, { target: { value: 'Hello modified' } });
    fireEvent.change(targetArea, { target: { value: 'Hola modificado' } });

    // Click Save Changes
    const saveBtn = screen.getByRole('button', { name: 'Save Changes' });
    fireEvent.click(saveBtn);

    await waitFor(async () => {
      expect(drillSpy).toHaveBeenCalledWith('art-edit-existing');
      const updatedInDb = await db.articles.get('art-edit-existing');
      expect(updatedInDb?.title).toBe('Updated Title');
      expect(updatedInDb?.sourceText).toBe('Hello modified');
      expect(updatedInDb?.targetText).toBe('Hola modificado');
      // Crucial: currentCount must NOT be reset
      expect(updatedInDb?.currentCount).toBe(142);
    });
  });

  it('loads existing audio in edit mode and allows removing audio', async () => {
    const artId = 'art-with-audio';
    await db.articles.add({
      id: artId,
      title: 'Audio Edit Test',
      sourceText: '',
      targetText: 'Texto con audio',
      sourceLang: 'es-ES',
      targetLang: 'es-ES',
      mode: 'direct_foreign',
      targetCount: 300,
      currentCount: 50,
      createdAt: 1000,
      updatedAt: 1000,
      isArchived: 0,
    });

    await db.audios.add({
      id: 'existing-audio-id',
      articleId: artId,
      blob: new Blob(['audio-data'], { type: 'audio/mpeg' }),
      mimeType: 'audio/mpeg',
      fileName: 'existing.mp3',
      fileSize: 10,
      duration: 5,
      sourceType: 'upload',
      createdAt: 1000,
    });

    const drillSpy = vi.fn();
    render(<CorpusStudio editArticleId={artId} onCancel={vi.fn()} onStartDrill={drillSpy} />);

    // Verify audio ready is shown
    expect(await screen.findByText(/Audio Ready/i)).toBeDefined();

    // Click Remove audio
    const removeBtn = screen.getByRole('button', { name: 'Remove' });
    fireEvent.click(removeBtn);
    expect(screen.queryByText(/Audio Ready/i)).toBeNull();

    // Save changes
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    await waitFor(async () => {
      expect(drillSpy).toHaveBeenCalledWith(artId);
      const remainingAudios = await db.audios.where('articleId').equals(artId).toArray();
      expect(remainingAudios.length).toBe(0);
    });
  });
});
