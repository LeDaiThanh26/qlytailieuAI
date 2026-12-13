package com.example.qlytailieuAI.qlytailieuAI.repository;

import com.example.qlytailieuAI.qlytailieuAI.entity.Conversation;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface ConversationRepository
        extends JpaRepository<Conversation, String> {

    // Lấy danh sách hội thoại của người dùng.
    List<Conversation> findAllByUser_IdOrderByUpdatedAtDesc(
            Integer userId
    );

    // Chỉ lấy hội thoại khi đúng chủ sở hữu.
    Optional<Conversation> findByIdAndUser_Id(
            String conversationId,
            Integer userId
    );
}