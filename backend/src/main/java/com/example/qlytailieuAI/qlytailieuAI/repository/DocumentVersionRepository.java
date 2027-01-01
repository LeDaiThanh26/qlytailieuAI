package com.example.qlytailieuAI.qlytailieuAI.repository;

import com.example.qlytailieuAI.qlytailieuAI.entity.DocumentVersion;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface DocumentVersionRepository
        extends JpaRepository<DocumentVersion, Integer> {

    Optional<DocumentVersion>
    findTopByDocument_IdAndIsCurrentTrueOrderByVersionNumberDesc(
            Integer documentId
    );

    Optional<DocumentVersion> findTopByDocument_IdOrderByVersionNumberDesc(
            Integer documentId
    );

    List<DocumentVersion> findAllByDocument_IdOrderByVersionNumberDesc(
            Integer documentId
    );

    @Query("SELECT dv.id FROM DocumentVersion dv WHERE dv.document.id = :documentId")
    List<Integer> findIdsByDocumentId(@Param("documentId") Integer documentId);

    @Query("SELECT dv.storagePath FROM DocumentVersion dv WHERE dv.document.id = :documentId")
    List<String> findStoragePathsByDocumentId(@Param("documentId") Integer documentId);

    @Query("SELECT dv.document.id FROM DocumentVersion dv WHERE dv.id = :versionId")
    Optional<Integer> findDocumentIdById(@Param("versionId") Integer versionId);

    Optional<DocumentVersion> findByDocument_IdAndIsCurrentTrue(
            Integer documentId
    );

    List<DocumentVersion> findAllByDocument_IdInAndIsCurrentTrue(
            List<Integer> documentIds
    );

    Optional<DocumentVersion> findByIdAndDocument_Id(
            Integer versionId,
            Integer documentId
    );

    @Modifying
    @Query("DELETE FROM DocumentVersion dv WHERE dv.document.id = :documentId")
    void deleteByDocumentId(@Param("documentId") Integer documentId);

    @Query("SELECT COALESCE(SUM(dv.fileSize), 0) FROM DocumentVersion dv WHERE COALESCE(dv.document.deleted, false) = false")
    long sumActiveFileSize();

    @Query("""
        SELECT dv FROM DocumentVersion dv
        JOIN FETCH dv.document d
        WHERE d.uploader.id = :userId
          AND COALESCE(d.deleted, false) = false
          AND dv.isCurrent = true
          AND dv.sha256Hash = :sha256
        ORDER BY dv.createdAt DESC
    """)
    List<DocumentVersion> findCurrentVersionsByUploaderAndSha256(
            @Param("userId") Integer userId,
            @Param("sha256") String sha256
    );
}
