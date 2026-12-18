package com.documind.repository;

import com.documind.service.StorageStatsProvider;
import java.util.UUID;
import org.springframework.stereotype.Component;

@Component
public class DocumentStorageStatsProvider implements StorageStatsProvider {

    private final DocumentRepository documentRepository;

    public DocumentStorageStatsProvider(DocumentRepository documentRepository) {
        this.documentRepository = documentRepository;
    }

    @Override
    public StorageStats getStorageStats(UUID userId) {
        long used = documentRepository.sumFileSizeByUserId(userId);
        long count = documentRepository.countByUserId(userId);
        return new StorageStats(used, count);
    }
}
