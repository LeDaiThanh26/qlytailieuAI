package com.example.qlytailieuAI.qlytailieuAI.repository;

import com.example.qlytailieuAI.qlytailieuAI.entity.ProcessingTask;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface ProcessingTaskRepository extends JpaRepository<ProcessingTask, Integer> {

    List<ProcessingTask> findByDocumentVersion_IdOrderByStartedAtDesc(Integer documentVersionId);

    Optional<ProcessingTask> findTopByDocumentVersion_IdOrderByStartedAtDesc(Integer documentVersionId);

    List<ProcessingTask> findByDocumentVersion_IdOrderByIdDesc(Integer documentVersionId);

    Optional<ProcessingTask> findTopByDocumentVersion_IdOrderByIdDesc(Integer documentVersionId);

    List<ProcessingTask> findByStatusIn(List<String> statuses);

    @Modifying
    @Query("DELETE FROM ProcessingTask pt WHERE pt.documentVersion.id IN :versionIds")
    void deleteByVersionIds(@Param("versionIds") List<Integer> versionIds);

    @Query("SELECT pt.status, COUNT(pt) FROM ProcessingTask pt GROUP BY pt.status")
    List<Object[]> countGroupedByStatus();
}