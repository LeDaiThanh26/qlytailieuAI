package com.example.qlytailieuAI.qlytailieuAI.repository;

import com.example.qlytailieuAI.qlytailieuAI.entity.ReferenceSource;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface ReferenceSourceRepository
        extends JpaRepository<ReferenceSource, Integer> {

    List<ReferenceSource> findByMessage_Id(Integer messageId);

    void deleteAllByMessage_IdIn(List<Integer> messageIds);

    @Modifying
    @Query("DELETE FROM ReferenceSource r WHERE r.textChunk.id IN :textChunkIds")
    void deleteByTextChunkIds(@Param("textChunkIds") List<Integer> textChunkIds);

    @Query("SELECT r FROM ReferenceSource r JOIN FETCH r.textChunk tc JOIN FETCH tc.extractedContent ec JOIN FETCH ec.documentVersion dv JOIN FETCH dv.document d WHERE r.message.id IN :messageIds")
    List<ReferenceSource> findByMessage_IdInWithDetails(@Param("messageIds") List<Integer> messageIds);
}