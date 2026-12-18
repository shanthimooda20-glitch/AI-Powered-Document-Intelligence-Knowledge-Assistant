package com.documind.document;

import com.documind.dto.document.DocumentPreviewResponse;
import com.documind.dto.document.DocumentResponse;
import com.documind.dto.document.DocumentStatusResponse;
import com.documind.dto.document.PagedResponse;
import com.documind.dto.document.UpdateDocumentRequest;
import com.documind.entity.Document;
import com.documind.entity.DocumentChunk;
import com.documind.entity.DocumentStatus;
import com.documind.entity.User;
import com.documind.exception.BadRequestException;
import com.documind.exception.ResourceNotFoundException;
import com.documind.repository.DocumentChunkRepository;
import com.documind.repository.DocumentEmbeddingRepository;
import com.documind.repository.DocumentRepository;
import com.documind.repository.UserRepository;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.multipart.MultipartFile;

@Service
public class DocumentService {

    private final DocumentRepository documentRepository;
    private final DocumentChunkRepository chunkRepository;
    private final DocumentEmbeddingRepository embeddingRepository;
    private final UserRepository userRepository;
    private final DocumentValidationService validationService;
    private final DocumentStorageService storageService;
    private final DocumentProcessingService processingService;
    private final TransactionTemplate transactionTemplate;
    private final boolean asyncProcessingEnabled;

    public DocumentService(
            DocumentRepository documentRepository,
            DocumentChunkRepository chunkRepository,
            DocumentEmbeddingRepository embeddingRepository,
            UserRepository userRepository,
            DocumentValidationService validationService,
            DocumentStorageService storageService,
            DocumentProcessingService processingService,
            TransactionTemplate transactionTemplate,
            @Value("${documind.processing.async:true}") boolean asyncProcessingEnabled
    ) {
        this.documentRepository = documentRepository;
        this.chunkRepository = chunkRepository;
        this.embeddingRepository = embeddingRepository;
        this.userRepository = userRepository;
        this.validationService = validationService;
        this.storageService = storageService;
        this.processingService = processingService;
        this.transactionTemplate = transactionTemplate;
        this.asyncProcessingEnabled = asyncProcessingEnabled;
    }

    public List<DocumentResponse> uploadDocuments(UUID userId, List<MultipartFile> files) {
        if (files == null || files.isEmpty()) {
            throw new BadRequestException("At least one file must be provided");
        }
        if (files.size() > 10) {
            throw new BadRequestException("Maximum 10 files can be uploaded in a single request");
        }

        List<DocumentResponse> responses = new ArrayList<>();
        long batchSize = files.stream().mapToLong(MultipartFile::getSize).sum();
        long currentUsed = documentRepository.sumFileSizeByUserId(userId);

        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));
        if (currentUsed + batchSize > user.getStorageQuotaBytes()) {
            throw new BadRequestException("User storage quota exceeded. Delete older documents to upload new files.");
        }

        for (MultipartFile file : files) {
            Document saved = transactionTemplate.execute(status -> persistSingleUpload(userId, file));
            if (saved != null) {
                if (asyncProcessingEnabled) {
                    processingService.processDocumentAsync(saved.getId());
                } else {
                    processingService.processDocumentSync(saved.getId());
                }
                responses.add(toResponse(findOwnedDocument(userId, saved.getId())));
            }
        }
        return responses;
    }

    private Document persistSingleUpload(UUID userId, MultipartFile file) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));
        long currentUsed = documentRepository.sumFileSizeByUserId(userId);
        DocumentValidationService.ValidatedFile validated = validationService.validate(file, user, currentUsed);

        String storagePath = storageService.store(userId, validated.originalFilename(), validated.bytes());

        try {
            Document doc = new Document();
            doc.setUser(user);
            doc.setOriginalFilename(validated.originalFilename());
            doc.setTitle(stripExtension(validated.originalFilename()));
            doc.setContentType(validated.contentType());
            doc.setFileSize(validated.bytes().length);
            doc.setFileHash(validated.fileHash());
            doc.setStoragePath(storagePath);
            doc.setStatus(DocumentStatus.UPLOADED);
            return documentRepository.save(doc);
        } catch (RuntimeException ex) {
            storageService.deleteQuietly(storagePath);
            throw ex;
        }
    }

    @Transactional(readOnly = true)
    public PagedResponse<DocumentResponse> listDocuments(
            UUID userId,
            int page,
            int size,
            String search,
            DocumentStatus status
    ) {
        int safePage = Math.max(page, 0);
        int safeSize = Math.min(Math.max(size, 1), 100);
        Pageable pageable = PageRequest.of(safePage, safeSize, Sort.by(Sort.Direction.DESC, "createdAt"));

        Page<Document> result;
        if (search != null && !search.isBlank()) {
            result = documentRepository.searchByUser(userId, status, search.trim(), pageable);
        } else if (status != null) {
            result = documentRepository.findByUserIdAndStatus(userId, status, pageable);
        } else {
            result = documentRepository.findByUserId(userId, pageable);
        }

        List<DocumentResponse> items = result.getContent().stream().map(this::toResponse).toList();
        return new PagedResponse<>(
                items,
                result.getNumber(),
                result.getSize(),
                result.getTotalElements(),
                result.getTotalPages(),
                result.isLast()
        );
    }

    @Transactional(readOnly = true)
    public DocumentResponse getDocument(UUID userId, UUID documentId) {
        return toResponse(findOwnedDocument(userId, documentId));
    }

    @Transactional(readOnly = true)
    public DocumentStatusResponse getStatus(UUID userId, UUID documentId) {
        Document doc = findOwnedDocument(userId, documentId);
        return new DocumentStatusResponse(
                doc.getId(),
                doc.getStatus(),
                doc.getErrorMessage(),
                doc.getPageCount(),
                doc.getChunkCount(),
                doc.getWordCount(),
                doc.getProcessedAt()
        );
    }

    @Transactional(readOnly = true)
    public DocumentPreviewResponse getPreview(UUID userId, UUID documentId) {
        Document doc = findOwnedDocument(userId, documentId);
        List<DocumentChunk> chunks = chunkRepository.findByDocumentIdAndUserIdOrderByChunkIndexAsc(documentId, userId);
        List<DocumentPreviewResponse.PageChunkPreview> previews = chunks.stream()
                .map(c -> new DocumentPreviewResponse.PageChunkPreview(
                        c.getId(),
                        c.getChunkIndex(),
                        c.getPageNumber(),
                        c.getSectionTitle(),
                        c.getContent()
                ))
                .toList();
        return new DocumentPreviewResponse(
                doc.getId(),
                doc.getTitle(),
                doc.getOriginalFilename(),
                doc.getContentType(),
                doc.getPageCount(),
                doc.getWordCount(),
                previews
        );
    }

    @Transactional
    public DocumentResponse renameDocument(UUID userId, UUID documentId, UpdateDocumentRequest request) {
        Document doc = findOwnedDocument(userId, documentId);
        doc.setTitle(request.title().trim());
        return toResponse(documentRepository.save(doc));
    }

    @Transactional
    public void deleteDocument(UUID userId, UUID documentId) {
        Document doc = findOwnedDocument(userId, documentId);
        String storagePath = doc.getStoragePath();
        embeddingRepository.deleteByDocumentId(documentId);
        chunkRepository.deleteByDocumentId(documentId);
        documentRepository.flush();
        documentRepository.delete(doc);
        storageService.deleteQuietly(storagePath);
    }

    @Transactional(readOnly = true)
    public DownloadableFile downloadDocument(UUID userId, UUID documentId) {
        Document doc = findOwnedDocument(userId, documentId);
        Resource resource = storageService.loadAsResource(doc.getStoragePath());
        return new DownloadableFile(doc.getOriginalFilename(), doc.getContentType(), resource);
    }

    public DocumentStatusResponse retryProcessing(UUID userId, UUID documentId) {
        Document doc = findOwnedDocument(userId, documentId);
        if (doc.getStatus() == DocumentStatus.PROCESSING) {
            throw new BadRequestException("Document is already being processed");
        }
        transactionTemplate.executeWithoutResult(status -> {
            Document d = findOwnedDocument(userId, documentId);
            d.setStatus(DocumentStatus.UPLOADED);
            d.setErrorMessage(null);
            documentRepository.save(d);
        });
        if (asyncProcessingEnabled) {
            processingService.processDocumentAsync(documentId);
        } else {
            processingService.processDocumentSync(documentId);
        }
        return getStatus(userId, documentId);
    }

    public Document findOwnedDocument(UUID userId, UUID documentId) {
        return documentRepository.findByIdAndUserId(documentId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Document not found"));
    }

    private String stripExtension(String filename) {
        int dot = filename.lastIndexOf('.');
        return dot > 0 ? filename.substring(0, dot) : filename;
    }

    public DocumentResponse toResponse(Document doc) {
        return new DocumentResponse(
                doc.getId(),
                doc.getOriginalFilename(),
                doc.getTitle(),
                doc.getContentType(),
                doc.getFileSize(),
                doc.getStatus(),
                doc.getErrorMessage(),
                doc.getPageCount(),
                doc.getChunkCount(),
                doc.getWordCount(),
                doc.getProcessedAt(),
                doc.getCreatedAt(),
                doc.getUpdatedAt()
        );
    }

    public record DownloadableFile(String filename, String contentType, Resource resource) {
    }
}
