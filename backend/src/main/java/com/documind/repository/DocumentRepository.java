package com.documind.repository;

import com.documind.entity.Document;
import com.documind.entity.DocumentStatus;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface DocumentRepository extends JpaRepository<Document, UUID> {

    Optional<Document> findByIdAndUserId(UUID id, UUID userId);

    boolean existsByUserIdAndFileHash(UUID userId, String fileHash);

    Page<Document> findByUserId(UUID userId, Pageable pageable);

    Page<Document> findByUserIdAndStatus(UUID userId, DocumentStatus status, Pageable pageable);

    @Query("""
            SELECT d FROM Document d
            WHERE d.user.id = :userId
              AND (:status IS NULL OR d.status = :status)
              AND (LOWER(d.title) LIKE LOWER(CONCAT('%', :query, '%'))
                   OR LOWER(d.originalFilename) LIKE LOWER(CONCAT('%', :query, '%')))
            """)
    Page<Document> searchByUser(
            @Param("userId") UUID userId,
            @Param("status") DocumentStatus status,
            @Param("query") String query,
            Pageable pageable
    );

    List<Document> findTop5ByUserIdOrderByCreatedAtDesc(UUID userId);

    List<Document> findByUserIdAndIdIn(UUID userId, List<UUID> ids);

    long countByUserId(UUID userId);

    long countByUserIdAndStatus(UUID userId, DocumentStatus status);

    @Query("SELECT COALESCE(SUM(d.fileSize), 0) FROM Document d WHERE d.user.id = :userId")
    long sumFileSizeByUserId(@Param("userId") UUID userId);
}
