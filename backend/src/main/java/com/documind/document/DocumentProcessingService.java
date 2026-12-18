package com.documind.document;

import com.documind.embeddings.ChunkEmbeddingPipeline;
import com.documind.entity.Document;
import com.documind.entity.DocumentChunk;
import com.documind.entity.DocumentStatus;
import com.documind.repository.DocumentChunkRepository;
import com.documind.repository.DocumentEmbeddingRepository;
import com.documind.repository.DocumentRepository;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class DocumentProcessingService {

    private static final Logger log = LoggerFactory.getLogger(DocumentProcessingService.class);

    private final DocumentRepository documentRepository;
    private final DocumentChunkRepository chunkRepository;
    private final DocumentEmbeddingRepository embeddingRepository;
    private final DocumentStorageService storageService;
    private final DocumentExtractionService extractionService;
    private final TextChunkingService chunkingService;
    private final Optional<ChunkEmbeddingPipeline> embeddingPipeline;
    private final TransactionTemplate transactionTemplate;

    public DocumentProcessingService(
            DocumentRepository documentRepository,
            DocumentChunkRepository chunkRepository,
            DocumentEmbeddingRepository embeddingRepository,
            DocumentStorageService storageService,
            DocumentExtractionService extractionService,
            TextChunkingService chunkingService,
            Optional<ChunkEmbeddingPipeline> embeddingPipeline,
            TransactionTemplate transactionTemplate
    ) {
        this.documentRepository = documentRepository;
        this.chunkRepository = chunkRepository;
        this.embeddingRepository = embeddingRepository;
        this.storageService = storageService;
        this.extractionService = extractionService;
        this.chunkingService = chunkingService;
        this.embeddingPipeline = embeddingPipeline;
        this.transactionTemplate = transactionTemplate;
    }

    @Async("documentTaskExecutor")
    public void processDocumentAsync(UUID documentId) {
        processDocumentSync(documentId);
    }

    public void processDocumentSync(UUID documentId) {
        try {
            transactionTemplate.executeWithoutResult(status -> runProcessing(documentId));
        } catch (Exception ex) {
            log.error("Failed to process document {}: {}", documentId, ex.getMessage(), ex);
            markFailedInNewTransaction(documentId, ex.getMessage());
        }
    }

    private void runProcessing(UUID documentId) {
        Document document = documentRepository.findById(documentId).orElse(null);
        if (document == null) {
            log.warn("Skipping processing; document {} not found", documentId);
            return;
        }

        document.setStatus(DocumentStatus.PROCESSING);
        document.setErrorMessage(null);
        documentRepository.save(document);

        byte[] bytes = storageService.readBytes(document.getStoragePath());
        DocumentExtractionService.ExtractedDocument extracted = extractionService.extract(
                bytes,
                document.getContentType(),
                document.getOriginalFilename()
        );

        embeddingRepository.deleteByDocumentId(document.getId());
        embeddingRepository.flush();
        chunkRepository.deleteByDocumentId(document.getId());
        chunkRepository.flush();

        List<TextChunkingService.TextChunk> rawChunks = chunkingService.chunkDocument(extracted);
        List<DocumentChunk> entities = new ArrayList<>(rawChunks.size());
        for (TextChunkingService.TextChunk rc : rawChunks) {
            DocumentChunk chunk = new DocumentChunk();
            chunk.setDocument(document);
            chunk.setUserId(document.getUser().getId());
            chunk.setChunkIndex(rc.chunkIndex());
            chunk.setPageNumber(rc.pageNumber());
            chunk.setSectionTitle(rc.sectionTitle());
            chunk.setContent(rc.content());
            chunk.setTokenCount(rc.tokenCount());
            chunk.setCharCount(rc.charCount());
            entities.add(chunk);
        }

        List<DocumentChunk> savedChunks = chunkRepository.saveAllAndFlush(entities);
        if (embeddingPipeline.isPresent() && !savedChunks.isEmpty()) {
            embeddingPipeline.get().embedAndStoreChunks(document, savedChunks);
        }

        document.setPageCount(extracted.totalPages());
        document.setWordCount(extracted.totalWords());
        document.setChunkCount(savedChunks.size());
        document.setStatus(DocumentStatus.COMPLETED);
        document.setProcessedAt(Instant.now());
        document.setErrorMessage(null);
        documentRepository.save(document);
        log.info("Processed document {} ({} pages, {} chunks)", document.getId(), extracted.totalPages(), savedChunks.size());
    }

    private void markFailedInNewTransaction(UUID documentId, String errorMessage) {
        TransactionTemplate requiresNew = new TransactionTemplate(transactionTemplate.getTransactionManager());
        requiresNew.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        requiresNew.executeWithoutResult(status -> documentRepository.findById(documentId).ifPresent(doc -> {
            doc.setStatus(DocumentStatus.FAILED);
            doc.setErrorMessage(sanitizeError(errorMessage));
            documentRepository.save(doc);
        }));
    }

    private String sanitizeError(String message) {
        if (message == null || message.isBlank()) {
            return "Document processing failed";
        }
        return message.length() > 500 ? message.substring(0, 500) : message;
    }
}
