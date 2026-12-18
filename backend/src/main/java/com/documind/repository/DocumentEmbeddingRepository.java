package com.documind.repository;

import com.documind.entity.DocumentEmbedding;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface DocumentEmbeddingRepository extends JpaRepository<DocumentEmbedding, UUID> {

    @Query("SELECT e FROM DocumentEmbedding e JOIN FETCH e.chunk c JOIN FETCH e.document d " +
            "WHERE e.userId = :userId AND d.status = 'COMPLETED'")
    List<DocumentEmbedding> findCompletedByUserId(@Param("userId") UUID userId);

    @Modifying
    @Query("DELETE FROM DocumentEmbedding e WHERE e.document.id = :documentId")
    void deleteByDocumentId(@Param("documentId") UUID documentId);
}
