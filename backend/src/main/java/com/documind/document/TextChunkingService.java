package com.documind.document;

import java.util.ArrayList;
import java.util.List;
import org.springframework.stereotype.Service;

@Service
public class TextChunkingService {

    private static final int DEFAULT_CHUNK_CHARS = 1200;
    private static final int DEFAULT_OVERLAP_CHARS = 200;

    public List<TextChunk> chunkDocument(DocumentExtractionService.ExtractedDocument extracted) {
        return chunkDocument(extracted, DEFAULT_CHUNK_CHARS, DEFAULT_OVERLAP_CHARS);
    }

    public List<TextChunk> chunkDocument(
            DocumentExtractionService.ExtractedDocument extracted,
            int maxChunkChars,
            int overlapChars
    ) {
        List<TextChunk> chunks = new ArrayList<>();
        int chunkIndex = 0;

        for (DocumentExtractionService.ExtractedPage page : extracted.pages()) {
            String text = page.text();
            if (text == null || text.isBlank()) {
                continue;
            }

            int start = 0;
            while (start < text.length()) {
                int end = Math.min(start + maxChunkChars, text.length());
                if (end < text.length()) {
                    end = findBestBreakPoint(text, start, end);
                }

                String chunkContent = text.substring(start, end).trim();
                if (!chunkContent.isEmpty()) {
                    int tokenEstimate = Math.max(1, (int) Math.ceil(chunkContent.length() / 4.0));
                    chunks.add(new TextChunk(
                            chunkIndex++,
                            page.pageNumber(),
                            page.sectionTitle(),
                            chunkContent,
                            tokenEstimate,
                            chunkContent.length()
                    ));
                }

                if (end >= text.length()) {
                    break;
                }
                int nextStart = Math.max(start + 1, end - overlapChars);
                start = nextStart;
            }
        }

        return chunks;
    }

    private int findBestBreakPoint(String text, int start, int proposedEnd) {
        int minSearch = start + (proposedEnd - start) / 2;
        int paragraphBreak = text.lastIndexOf("\n\n", proposedEnd);
        if (paragraphBreak >= minSearch) {
            return paragraphBreak;
        }
        int sentenceBreak = Math.max(
                text.lastIndexOf(". ", proposedEnd),
                Math.max(text.lastIndexOf("? ", proposedEnd), text.lastIndexOf("! ", proposedEnd))
        );
        if (sentenceBreak >= minSearch) {
            return sentenceBreak + 1;
        }
        int wordBreak = text.lastIndexOf(' ', proposedEnd);
        if (wordBreak >= minSearch) {
            return wordBreak;
        }
        return proposedEnd;
    }

    public record TextChunk(
            int chunkIndex,
            int pageNumber,
            String sectionTitle,
            String content,
            int tokenCount,
            int charCount
    ) {
    }
}
