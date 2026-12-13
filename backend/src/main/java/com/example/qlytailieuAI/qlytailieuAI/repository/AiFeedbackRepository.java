package com.example.qlytailieuAI.qlytailieuAI.repository;

import com.example.qlytailieuAI.qlytailieuAI.entity.AiFeedback;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface AiFeedbackRepository
        extends JpaRepository<AiFeedback, Integer> {

    Optional<AiFeedback> findByMessage_IdAndUser_Id(
            Integer messageId,
            Integer userId
    );

    void deleteAllByMessage_IdIn(java.util.List<Integer> messageIds);

    long countByRatingIgnoreCase(String rating);

    @Query("""
        SELECT f FROM AiFeedback f
        JOIN FETCH f.user u
        JOIN FETCH f.message m
        JOIN FETCH m.conversation c
        WHERE (:rating IS NULL OR :rating = '' OR UPPER(f.rating) = UPPER(:rating))
        ORDER BY f.createdAt DESC, f.id DESC
    """)
    List<AiFeedback> findAllWithDetails(@Param("rating") String rating);
}