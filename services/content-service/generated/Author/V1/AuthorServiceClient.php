<?php
// GENERATED CODE -- DO NOT EDIT!

namespace Author\V1;

/**
 */
class AuthorServiceClient extends \Grpc\BaseStub {

    /**
     * @param string $hostname hostname
     * @param array $opts channel options
     * @param \Grpc\Channel $channel (optional) re-use channel object
     */
    public function __construct($hostname, $opts, $channel = null) {
        parent::__construct($hostname, $opts, $channel);
    }

    /**
     * @param \Author\V1\GetAuthorForPublicationRequest $argument input argument
     * @param array $metadata metadata
     * @param array $options call options
     * @return \Grpc\UnaryCall
     */
    public function GetAuthorForPublication(\Author\V1\GetAuthorForPublicationRequest $argument,
      $metadata = [], $options = []) {
        return $this->_simpleRequest('/author.v1.AuthorService/GetAuthorForPublication',
        $argument,
        ['\Author\V1\GetAuthorForPublicationResponse', 'decode'],
        $metadata, $options);
    }

    /**
     * @param \Author\V1\GetPublicAuthorRequest $argument input argument
     * @param array $metadata metadata
     * @param array $options call options
     * @return \Grpc\UnaryCall
     */
    public function GetPublicAuthor(\Author\V1\GetPublicAuthorRequest $argument,
      $metadata = [], $options = []) {
        return $this->_simpleRequest('/author.v1.AuthorService/GetPublicAuthor',
        $argument,
        ['\Author\V1\GetPublicAuthorResponse', 'decode'],
        $metadata, $options);
    }

    /**
     * @param \Author\V1\BatchGetPublicAuthorsRequest $argument input argument
     * @param array $metadata metadata
     * @param array $options call options
     * @return \Grpc\UnaryCall
     */
    public function BatchGetPublicAuthors(\Author\V1\BatchGetPublicAuthorsRequest $argument,
      $metadata = [], $options = []) {
        return $this->_simpleRequest('/author.v1.AuthorService/BatchGetPublicAuthors',
        $argument,
        ['\Author\V1\BatchGetPublicAuthorsResponse', 'decode'],
        $metadata, $options);
    }

}
