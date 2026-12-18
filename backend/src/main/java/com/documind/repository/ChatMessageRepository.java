package com.documind.repository;

import com.documind.entity.ChatMessage;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ChatMessageRepository extends JpaRepository<ChatMessage, UUID> {

    List<ChatMessage> findByConversationIdAndUserIdOrderByCreatedAtAsc(UUID conversationId, UUID userId);

    long countByUserIdAndRole(UUID userId, String role);

    long countByConversationId(UUID conversationId);

    @Modifying
    @Query("DELETE FROM ChatMessage m WHERE m.conversation.id = :conversationId")
    void deleteByConversationId(@Param("conversationId") UUID conversationId);
}
