package com.example.qlytailieuAI.qlytailieuAI.repository;

import com.example.qlytailieuAI.qlytailieuAI.entity.Message;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

public interface MessageRepository
        extends JpaRepository<Message, Integer> {

    // Lấy lịch sử tin nhắn theo thời gian gửi.
    List<Message> findAllByConversation_IdOrderBySentAtAsc(
            String conversationId
    );

    // Kiểm tra tin nhắn có thuộc hội thoại hay không.
    Optional<Message> findByIdAndConversation_Id(
            Integer messageId,
            String conversationId
    );
    void deleteAllByConversation_Id(String conversationId);
    Optional<Message> findByIdAndConversation_User_Id(
        Integer messageId,
        Integer userId
    );

    long countBySenderRoleIgnoreCase(String senderRole);

    @Query("""
        SELECT FUNCTION('DATE', m.sentAt), COUNT(m)
        FROM Message m
        WHERE UPPER(m.senderRole) = 'USER'
          AND m.sentAt >= :since
        GROUP BY FUNCTION('DATE', m.sentAt)
    """)
    List<Object[]> countQuestionsPerDay(@Param("since") LocalDateTime since);

    List<Message> findAllByConversation_IdInOrderBySentAtAsc(List<String> conversationIds);
}